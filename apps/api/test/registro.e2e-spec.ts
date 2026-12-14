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
import { AppModule } from './../src/app.module';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import type { PrismaClient } from './../src/generated/prisma/client';
import { asignacionDeRol, clientePropietario } from './propietario';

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
    const moduloPrueba: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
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
        OR: [{ telefono: { startsWith: PREFIJO_TELEFONOS } }, { telefono: TELEFONO_ESQUINA }],
      },
      select: { id: true },
    });
    const idsUsuarios = usuarios.map(function (usuario) {
      return usuario.id;
    });
    await prisma.cliente.updateMany({
      where: { id: { in: idsClientesSemilla }, usuarioId: { in: idsUsuarios } },
      data: { usuarioId: null },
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
      correo: 'nueva@correo.com',
      correoVerificado: false,
      rolAsignado: { id: expect.any(Number) as number, nombre: 'Cliente', clase: 'cliente' },
      empresaSuspendida: false,
    });
    const usuario = await prisma.usuario.findUniqueOrThrow({ where: { id: sesion.usuario.id } });
    expect(usuario.correo).toBe('nueva@correo.com');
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

  it('con el teléfono de Tienda La Esquina no enlaza ese perfil: crea uno propio y registra el caso para revisión (D161)', async function () {
    const antes = await prisma.cliente.findFirstOrThrow({ where: { telefono: TELEFONO_ESQUINA } });
    expect(antes.usuarioId).toBeNull();

    const respuesta = await registrar(
      '198.51.100.2',
      solicitud(TELEFONO_ESQUINA, { nombre: 'Otro nombre', direccion: 'Otra dirección' }),
    ).expect(201);
    const sesion = respuesta.body as RespuestaInicioSesion;

    const despues = await prisma.cliente.findUniqueOrThrow({ where: { id: antes.id } });
    expect(despues).toMatchObject({
      usuarioId: null,
      nombre: 'Tienda La Esquina',
      direccion: 'Calle 10 # 5-20',
    });
    expect(
      await prisma.cliente.findUniqueOrThrow({ where: { usuarioId: sesion.usuario.id } }),
    ).toMatchObject({ nombre: 'Otro nombre', direccion: 'Otra dirección' });
    expect(
      await prisma.reclamoPerfilCliente.findMany({
        where: { usuarioId: sesion.usuario.id },
        select: { clienteId: true, motivo: true, origen: true },
      }),
    ).toEqual([
      { clienteId: antes.id, motivo: 'contacto_no_verificable', origen: 'registro_heredado' },
    ]);
  });

  it('con varios perfiles sin cuenta del mismo teléfono no enlaza ninguno y registra un conflicto', async function () {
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

    const respuesta = await registrar('198.51.100.3', solicitud('3059990010')).expect(201);
    const sesion = respuesta.body as RespuestaInicioSesion;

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
    expect(
      await prisma.reclamoPerfilCliente.findMany({
        where: { usuarioId: sesion.usuario.id },
        select: { clienteId: true, motivo: true },
      }),
    ).toEqual([{ clienteId: idsClientesFixture[2], motivo: 'conflicto' }]);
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
