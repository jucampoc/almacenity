import './compra-local';
import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { hash } from 'bcryptjs';
import {
  PERMISOS_ROL_PREDETERMINADO,
  type PerfilUsuario,
  type RespuestaInicioSesion,
} from '@almacenity/tipos';
import { BuzonLocalCorreo } from './../src/comun/correo/buzon-local-correo';
import { CORREO_TRANSACCIONAL } from './../src/comun/correo/correo-transaccional';
import { TareasCuentasService } from './../src/seguridad/cuentas/tareas-cuentas';
import { mensajesPara } from './cuentas-e2e';
import { AppModule } from './../src/app.module';
import { MENSAJE_TELEFONO_CLIENTE_NO_DISPONIBLE } from './../src/comun/clientes/telefono-cliente';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import type { PrismaClient } from './../src/generated/prisma/client';
import { asignacionDeRol, clientePropietario } from './propietario';
import { huellaDe } from './huella-e2e';

const CONTRASENA = 'clave-segura-1';
const PREFIJO_TELEFONOS = '305999';
const TELEFONO_ESQUINA = '3000000101';
const VARIABLES = {
  CONFIAR_PROXY: '1',
  LIMITE_REGISTROS_POR_HORA: '10',
  LIMITE_FALLOS_POR_IP: '3',
};
const PATRON_429 = /^Demasiados intentos\. Intenta de nuevo en \d+ segundos?\.$/;

describe('Registro de clientes (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let buzon: BuzonLocalCorreo;
  let idsClientesSemilla: number[];
  let idsClientesFixture: number[] = [];
  const anteriores: Record<string, string | undefined> = {};

  function registrar(ip: string, cuerpo: object) {
    return request(app.getHttpServer())
      .post('/api/seguridad/registro')
      .set('X-Forwarded-For', ip)
      .send(cuerpo);
  }

  function solicitud(telefono: string, cambios: object = {}) {
    return {
      nombre: `Cliente registro ${telefono}`,
      telefono,
      direccion: 'Calle 99 # 1-01',
      contrasena: CONTRASENA,
      ...cambios,
    };
  }

  function mensaje(cuerpo: unknown) {
    return (cuerpo as { message: string | string[] }).message;
  }

  beforeAll(async function () {
    for (const [variable, valor] of Object.entries(VARIABLES)) {
      anteriores[variable] = process.env[variable];
      process.env[variable] = valor;
    }
    buzon = new BuzonLocalCorreo('test');
    const moduloPrueba: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(CORREO_TRANSACCIONAL)
      .useValue(buzon)
      .compile();
    app = moduloPrueba.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    prisma = clientePropietario();
    const semilla = await prisma.cliente.findMany({ select: { id: true } });
    idsClientesSemilla = semilla.map(function (cliente) {
      return cliente.id;
    });
  });

  afterAll(async function () {
    const usuarios = await prisma.usuario.findMany({
      where: {
        OR: [
          { telefono: { startsWith: PREFIJO_TELEFONOS } },
          { telefono: TELEFONO_ESQUINA },
          { correo: { endsWith: '@registro-e2e.prueba' } },
        ],
      },
      select: { id: true },
    });
    const idsUsuarios = usuarios.map(function (usuario) {
      return usuario.id;
    });
    await prisma.rechazoTelefonoCliente.deleteMany({
      where: { telefonoHmac: huellaDe(EMPRESA_INICIAL_ID, TELEFONO_ESQUINA) },
    });
    await prisma.cliente.deleteMany({
      where: {
        OR: [{ id: { in: idsClientesFixture } }, { usuarioId: { in: idsUsuarios } }],
        id: { notIn: idsClientesSemilla },
      },
    });
    await prisma.usuario.deleteMany({ where: { id: { in: idsUsuarios } } });
    for (const [variable, valor] of Object.entries(anteriores)) {
      if (valor === undefined) {
        delete process.env[variable];
      } else {
        process.env[variable] = valor;
      }
    }
    await app.close();
  });

  it('un registro exitoso devuelve un token válido con rol cliente y crea el cliente', async function () {
    const respuesta = await registrar(
      '198.51.100.1',
      solicitud('3059990001', { correo: 'Nueva@Correo.COM' }),
    ).expect(201);
    const sesion = respuesta.body as RespuestaInicioSesion;

    expect(sesion.usuario).toEqual({
      id: expect.any(Number) as number,
      nombre: 'Cliente registro 3059990001',
      clase: 'cliente',
    });
    const perfil = await request(app.getHttpServer())
      .get('/api/seguridad/perfil')
      .set('Authorization', `Bearer ${sesion.tokenAcceso}`)
      .expect(200);
    expect(perfil.body as PerfilUsuario).toEqual({
      ...sesion.usuario,
      permisos: [...PERMISOS_ROL_PREDETERMINADO.cliente],
      telefono: '3059990001',
      correo: null,
      correoVerificado: false,
      rolAsignado: { id: expect.any(Number) as number, nombre: 'Cliente', clase: 'cliente' },
      empresaSuspendida: false,
    });
    const usuario = await prisma.usuario.findUniqueOrThrow({ where: { id: sesion.usuario.id } });
    expect(usuario.correo).toBeNull();
    expect(usuario.clase).toBe('cliente');
    const cliente = await prisma.cliente.findUniqueOrThrow({
      where: { usuarioId: sesion.usuario.id },
    });
    expect(cliente).toMatchObject({
      nombre: 'Cliente registro 3059990001',
      telefono: '3059990001',
      direccion: 'Calle 99 # 1-01',
      activo: true,
    });
  });

  it('un correo libre, uno ocupado y uno con invitación pendiente dan el mismo registro, el mismo perfil y el mismo aviso (D248)', async function () {
    const libre = 'libre@registro-e2e.prueba';
    const ocupado = 'ocupado@registro-e2e.prueba';
    const pendiente = 'pendiente@registro-e2e.prueba';
    const duena = await prisma.usuario.create({
      data: {
        nombre: 'Titular del correo',
        telefono: '3059990080',
        correo: ocupado,
        contrasenaHash: 'sin-uso',
        ...(await asignacionDeRol('empacador')),
      },
    });
    const invitada = await prisma.usuario.create({
      data: {
        nombre: 'Invitada',
        telefono: '3059990081',
        correo: pendiente,
        activo: false,
        activadaEn: null,
        contrasenaHash: null,
        ...(await asignacionDeRol('empacador')),
      },
    });
    const usuariosAntes = await prisma.usuario.count();

    const resultados: { estado: number; cabeceras: string[]; cuerpo: string; perfil: string }[] =
      [];
    const registrados: number[] = [];
    for (const [indice, correo] of [libre, ocupado.toUpperCase(), pendiente].entries()) {
      const telefono = `305999007${indice}`;
      const respuesta = await registrar('198.51.100.70', solicitud(telefono, { correo }));
      const sesion = respuesta.body as RespuestaInicioSesion;
      const perfil = await request(app.getHttpServer())
        .get('/api/seguridad/perfil')
        .set('Authorization', `Bearer ${sesion.tokenAcceso}`)
        .expect(200);
      registrados.push(sesion.usuario.id);
      const comparable = function (valor: unknown) {
        return JSON.stringify(valor)
          .replaceAll(sesion.tokenAcceso, 'TOKEN')
          .replaceAll(telefono, 'TELEFONO')
          .replaceAll(`"id":${sesion.usuario.id}`, '"id":0');
      };
      resultados.push({
        estado: respuesta.status,
        cabeceras: Object.keys(respuesta.headers).sort(),
        cuerpo: comparable(respuesta.body),
        perfil: comparable(perfil.body),
      });
    }
    await app.get(TareasCuentasService).esperar();

    expect(resultados[0].estado).toBe(201);
    expect(resultados[1]).toEqual(resultados[0]);
    expect(resultados[2]).toEqual(resultados[0]);
    const avisos = [libre, ocupado, pendiente].map(function (correo) {
      return mensajesPara(buzon, correo).map(function ({ asunto, texto }) {
        return { asunto, texto };
      });
    });
    expect(avisos[0]).toHaveLength(1);
    expect(avisos[1]).toEqual(avisos[0]);
    expect(avisos[2]).toEqual(avisos[0]);
    expect(avisos[0][0].texto).not.toContain('http');

    expect(await prisma.usuario.count()).toBe(usuariosAntes + 3);
    expect(await prisma.usuario.findUniqueOrThrow({ where: { id: duena.id } })).toEqual(duena);
    expect(await prisma.usuario.findUniqueOrThrow({ where: { id: invitada.id } })).toEqual(
      invitada,
    );
    expect(
      await prisma.usuario.count({ where: { id: { in: registrados }, correo: { not: null } } }),
    ).toBe(0);
    expect(
      await prisma.cliente.count({ where: { usuarioId: { in: [duena.id, invitada.id] } } }),
    ).toBe(0);
  });

  it('el teléfono de una invitación sin activar no se distingue de uno libre (D248)', async function () {
    const invitada = await prisma.usuario.create({
      data: {
        nombre: 'Invitada con teléfono',
        telefono: '3059990085',
        correo: 'con-telefono@registro-e2e.prueba',
        activo: false,
        activadaEn: null,
        contrasenaHash: null,
        ...(await asignacionDeRol('empacador')),
      },
    });
    await registrar('198.51.100.71', solicitud('3059990085')).expect(201);
    expect(
      (await prisma.usuario.findUniqueOrThrow({ where: { id: invitada.id } })).telefono,
    ).toBeNull();
  });

  it('con el teléfono de Tienda La Esquina responde un 409 genérico, no crea la cuenta y guarda el detalle interno (D167)', async function () {
    const antes = await prisma.cliente.findFirstOrThrow({ where: { telefono: TELEFONO_ESQUINA } });
    expect(antes.usuarioId).toBeNull();

    const respuesta = await registrar(
      '198.51.100.2',
      solicitud(TELEFONO_ESQUINA, { nombre: 'Otro nombre', direccion: 'Otra dirección' }),
    ).expect(409);

    expect(respuesta.body).toEqual({
      statusCode: 409,
      message: MENSAJE_TELEFONO_CLIENTE_NO_DISPONIBLE,
      error: 'Conflict',
    });
    expect(await prisma.cliente.findUniqueOrThrow({ where: { id: antes.id } })).toEqual(antes);
    expect(await prisma.usuario.count({ where: { telefono: TELEFONO_ESQUINA } })).toBe(0);
    expect(
      await prisma.rechazoTelefonoCliente.findMany({
        where: { telefonoHmac: huellaDe(EMPRESA_INICIAL_ID, TELEFONO_ESQUINA) },
        select: { empresaId: true, clienteId: true, operacion: true, realizadoPorId: true },
      }),
    ).toEqual([
      {
        empresaId: EMPRESA_INICIAL_ID,
        clienteId: antes.id,
        operacion: 'registro_heredado',
        realizadoPorId: null,
      },
    ]);
  });

  it('con varios perfiles del mismo teléfono no enlaza ninguno ni crea la cuenta', async function () {
    const contrasenaHash = await hash(CONTRASENA, 10);
    const ajeno = await prisma.usuario.create({
      data: {
        nombre: 'Dueño del cliente',
        telefono: '3059990900',
        ...(await asignacionDeRol('cliente')),
        contrasenaHash,
      },
    });
    const datos = [
      { nombre: 'Inactivo', telefono: '305 999 0010', activo: false, creadoEn: '2026-01-01' },
      {
        nombre: 'Con usuario',
        telefono: '305-999-0010',
        usuarioId: ajeno.id,
        creadoEn: '2026-01-02',
      },
      { nombre: 'Más antiguo', telefono: '(305) 999 0010', creadoEn: '2026-02-01' },
      { nombre: 'Más reciente', telefono: '3059990010', creadoEn: '2026-03-01' },
    ];
    const creados = [];
    for (const dato of datos) {
      creados.push(
        await prisma.cliente.create({
          data: {
            empresaId: EMPRESA_INICIAL_ID,
            ...dato,
            direccion: `Dirección ${dato.nombre}`,
            creadoEn: new Date(dato.creadoEn),
          },
        }),
      );
    }
    idsClientesFixture = creados.map(function (cliente) {
      return cliente.id;
    });

    await registrar('198.51.100.3', solicitud('3059990010')).expect(409);

    const resultado = await prisma.cliente.findMany({
      where: { id: { in: idsClientesFixture } },
      orderBy: { id: 'asc' },
    });
    expect(
      resultado.map(function (cliente) {
        return [cliente.nombre, cliente.usuarioId, cliente.direccion];
      }),
    ).toEqual([
      ['Inactivo', null, 'Dirección Inactivo'],
      ['Con usuario', ajeno.id, 'Dirección Con usuario'],
      ['Más antiguo', null, 'Dirección Más antiguo'],
      ['Más reciente', null, 'Dirección Más reciente'],
    ]);
    expect(await prisma.usuario.count({ where: { telefono: '3059990010' } })).toBe(0);
  });

  it('el teléfono de un usuario existente responde 409 con el mensaje para iniciar sesión', async function () {
    const respuesta = await registrar('198.51.100.4', solicitud('3000000002')).expect(409);

    expect(mensaje(respuesta.body)).toBe('Este teléfono ya tiene una cuenta. Inicia sesión.');
    expect(await prisma.usuario.count({ where: { telefono: '3000000002' } })).toBe(1);
  });

  it('un rol en el cuerpo responde 400 y no crea el usuario', async function () {
    const respuesta = await registrar(
      '198.51.100.5',
      solicitud('3059990020', { rol: 'dueno' }),
    ).expect(400);

    expect(mensaje(respuesta.body)).toEqual(['La propiedad rol no está permitida']);
    expect(await prisma.usuario.count({ where: { telefono: '3059990020' } })).toBe(0);
  });

  it.each([
    ['sin dirección', { direccion: undefined }, 'La dirección es obligatoria para un cliente'],
    [
      'con contraseña corta',
      { contrasena: 'corta' },
      'La contraseña debe tener entre 8 y 72 caracteres',
    ],
    [
      'con letras en el teléfono',
      { telefono: '30599900ab' },
      'El teléfono solo puede contener dígitos',
    ],
  ])('%s responde 400', async function (_caso, cambios, esperado) {
    const respuesta = await registrar('198.51.100.6', solicitud('3059990030', cambios)).expect(400);

    expect(mensaje(respuesta.body)).toEqual([esperado]);
  });

  it('los registros rechazados no suman al límite de inicios de sesión fallidos', async function () {
    for (let intento = 0; intento < 4; intento += 1) {
      await registrar('198.51.100.7', solicitud('3000000002')).expect(409);
      await registrar(
        '198.51.100.7',
        solicitud(`30599900${40 + intento}`, { contrasena: 'x' }),
      ).expect(400);
    }

    await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .set('X-Forwarded-For', '198.51.100.7')
      .send({ telefono: '3000000001', contrasena: 'contrasena-incorrecta' })
      .expect(401);
  });

  it('el registro once desde la misma IP en una hora responde 429', async function () {
    for (let intento = 0; intento < 10; intento += 1) {
      await registrar(
        '198.51.100.8',
        solicitud(`30599901${String(intento).padStart(2, '0')}`),
      ).expect(201);
    }

    const respuesta = await registrar('198.51.100.8', solicitud('3059990199')).expect(429);

    expect(mensaje(respuesta.body)).toMatch(PATRON_429);
    expect(Number(respuesta.headers['retry-after'])).toBeGreaterThan(3500);
    expect(await prisma.usuario.count({ where: { telefono: '3059990199' } })).toBe(0);
    await registrar('198.51.100.9', solicitud('3059990198')).expect(201);
  });
});
