import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { compare, hash } from 'bcryptjs';
import request from 'supertest';
import type { PerfilPropio, RespuestaInicioSesion } from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import type { PrismaClient } from './../src/generated/prisma/client';
import { asignacionDeRol, clientePropietario } from './propietario';
import type { RolDeSemilla } from './../prisma/roles-predeterminados';

const PREFIJO = '3990021';
const CONTRASENA = 'clave-perfil-1';
const RUTA_PERFIL = '/api/seguridad/perfil';
const RUTA_CONTRASENA = '/api/seguridad/perfil/contrasena';
const PATRON_SECRETO = /contrasena|hash/i;

describe('Perfil propio (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;

  async function entrar(telefono: string, contrasena = CONTRASENA) {
    return request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena });
  }

  async function token(telefono: string, contrasena = CONTRASENA) {
    const respuesta = await entrar(telefono, contrasena);
    expect(respuesta.status).toBe(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  function como(tokenAcceso: string, metodo: 'get' | 'patch' | 'put', ruta: string) {
    return request(app.getHttpServer())[metodo](ruta).set('Authorization', `Bearer ${tokenAcceso}`);
  }

  async function crearUsuario(sufijo: string, rol: RolDeSemilla, correo: string | null = null) {
    const usuario = await prisma.usuario.create({
      data: {
        nombre: `Perfil e2e ${sufijo}`,
        telefono: `${PREFIJO}${sufijo}`,
        correo,
        ...(await asignacionDeRol(rol)),
        contrasenaHash: await hash(CONTRASENA, 4),
      },
    });
    if (rol === 'cliente') {
      await prisma.cliente.create({
        data: {
          empresaId: EMPRESA_INICIAL_ID,
          usuarioId: usuario.id,
          nombre: usuario.nombre,
          telefono: usuario.telefono,
          direccion: 'Calle 1',
        },
      });
    }
    return usuario;
  }

  async function limpiar() {
    await prisma.cliente.deleteMany({ where: { telefono: { startsWith: PREFIJO } } });
    await prisma.cliente.deleteMany({ where: { usuario: { telefono: { startsWith: PREFIJO } } } });
    await prisma.usuario.deleteMany({ where: { telefono: { startsWith: PREFIJO } } });
  }

  beforeAll(async function () {
    const modulo: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    prisma = clientePropietario();
  });

  beforeEach(async function () {
    await limpiar();
  });

  afterAll(async function () {
    await limpiar();
    await app.close();
  });

  describe('autenticación', function () {
    it.each([
      ['get', RUTA_PERFIL],
      ['patch', RUTA_PERFIL],
      ['put', RUTA_CONTRASENA],
    ] as const)('%s %s sin sesión responde 401', async function (metodo, ruta) {
      await request(app.getHttpServer())[metodo](ruta).send({}).expect(401);
    });
  });

  describe('GET /perfil', function () {
    it('incluye teléfono y correo propios sin datos secretos', async function () {
      await crearUsuario('01', 'cliente', 'cliente@perfil-e2e.com');

      const respuesta = await como(await token(`${PREFIJO}01`), 'get', RUTA_PERFIL).expect(200);

      expect(respuesta.body).toMatchObject({
        nombre: 'Perfil e2e 01',
        clase: 'cliente',
        rolAsignado: { nombre: 'Cliente', clase: 'cliente' },
        telefono: `${PREFIJO}01`,
        correo: 'cliente@perfil-e2e.com',
      });
      expect(respuesta.text).not.toMatch(PATRON_SECRETO);
    });
  });

  describe('PATCH /perfil', function () {
    it('cambia el teléfono del usuario y de su cliente; el nuevo teléfono sirve para entrar', async function () {
      const cliente = await crearUsuario('02', 'cliente');
      const ajeno = await prisma.cliente.create({
        data: {
          empresaId: EMPRESA_INICIAL_ID,
          nombre: 'Cliente sin cuenta',
          telefono: `${PREFIJO}02`,
          direccion: 'Otra',
        },
      });

      const respuesta = await como(await token(`${PREFIJO}02`), 'patch', RUTA_PERFIL)
        .send({ telefono: `${PREFIJO}92` })
        .expect(200);

      expect((respuesta.body as PerfilPropio).telefono).toBe(`${PREFIJO}92`);
      expect(respuesta.text).not.toMatch(PATRON_SECRETO);
      const propio = await prisma.cliente.findUniqueOrThrow({ where: { usuarioId: cliente.id } });
      expect(propio.telefono).toBe(`${PREFIJO}92`);
      const intacto = await prisma.cliente.findUniqueOrThrow({ where: { id: ajeno.id } });
      expect(intacto.telefono).toBe(`${PREFIJO}02`);
      expect((await entrar(`${PREFIJO}92`)).status).toBe(200);
      expect((await entrar(`${PREFIJO}02`)).status).toBe(401);
    });

    it('el personal sin usuarios.gestionar también edita su perfil', async function () {
      await crearUsuario('03', 'empacador');

      const respuesta = await como(await token(`${PREFIJO}03`), 'patch', RUTA_PERFIL)
        .send({ telefono: `${PREFIJO}93`, correo: 'empacador@perfil-e2e.com' })
        .expect(200);

      expect(respuesta.body).toMatchObject({
        rolAsignado: { nombre: 'Empacador', clase: 'empleado' },
        telefono: `${PREFIJO}93`,
        correo: 'empacador@perfil-e2e.com',
      });
    });

    it('normaliza el correo y lo limpia con null', async function () {
      const usuario = await crearUsuario('04', 'cliente', 'antes@perfil-e2e.com');
      const tokenAcceso = await token(`${PREFIJO}04`);

      const normalizado = await como(tokenAcceso, 'patch', RUTA_PERFIL)
        .send({ correo: 'Nuevo@Perfil-E2E.COM' })
        .expect(200);
      expect((normalizado.body as PerfilPropio).correo).toBe('nuevo@perfil-e2e.com');

      const limpio = await como(tokenAcceso, 'patch', RUTA_PERFIL)
        .send({ correo: null })
        .expect(200);
      expect((limpio.body as PerfilPropio).correo).toBeNull();
      expect(
        (await prisma.usuario.findUniqueOrThrow({ where: { id: usuario.id } })).correo,
      ).toBeNull();
    });

    it.each([
      [{ telefono: '123456' }, 'El teléfono debe tener entre 7 y 15 dígitos'],
      [{ telefono: '1234567890123456' }, 'El teléfono debe tener entre 7 y 15 dígitos'],
      [{ telefono: '300-111-2233' }, 'El teléfono solo puede contener dígitos'],
      [{ telefono: null }, 'El teléfono es obligatorio'],
      [{ correo: 'sin-arroba' }, 'El correo no tiene un formato válido'],
    ])('rechaza %j con 400', async function (cuerpo, mensaje) {
      await crearUsuario('05', 'cliente');

      const respuesta = await como(await token(`${PREFIJO}05`), 'patch', RUTA_PERFIL)
        .send(cuerpo)
        .expect(400);

      expect((respuesta.body as { message: string[] }).message).toContain(mensaje);
    });

    it('no acepta un id de usuario: solo cambia la cuenta del token', async function () {
      await crearUsuario('06', 'cliente');
      const otro = await crearUsuario('07', 'cliente');

      await como(await token(`${PREFIJO}06`), 'patch', RUTA_PERFIL)
        .send({ id: otro.id, usuarioId: otro.id, telefono: `${PREFIJO}96` })
        .expect(400);

      const sinCambios = await prisma.usuario.findUniqueOrThrow({ where: { id: otro.id } });
      expect(sinCambios.telefono).toBe(`${PREFIJO}07`);
    });

    it('rechaza con 409 el teléfono de otra cuenta y no cambia usuario ni cliente', async function () {
      const cliente = await crearUsuario('08', 'cliente');
      await crearUsuario('09', 'encargada');

      const respuesta = await como(await token(`${PREFIJO}08`), 'patch', RUTA_PERFIL)
        .send({ telefono: `${PREFIJO}09` })
        .expect(409);

      expect((respuesta.body as { message: string }).message).toBe(
        'El teléfono ya está registrado',
      );
      expect((await prisma.usuario.findUniqueOrThrow({ where: { id: cliente.id } })).telefono).toBe(
        `${PREFIJO}08`,
      );
      expect(
        (await prisma.cliente.findUniqueOrThrow({ where: { usuarioId: cliente.id } })).telefono,
      ).toBe(`${PREFIJO}08`);
    });

    it('rechaza con 409 el correo de otra cuenta, sin distinguir mayúsculas', async function () {
      await crearUsuario('10', 'cliente');
      await crearUsuario('11', 'cliente', 'ocupado@perfil-e2e.com');

      const respuesta = await como(await token(`${PREFIJO}10`), 'patch', RUTA_PERFIL)
        .send({ correo: 'OCUPADO@perfil-e2e.com' })
        .expect(409);

      expect((respuesta.body as { message: string }).message).toBe('El correo ya está registrado');
    });

    it('conservar el propio teléfono o correo no es conflicto', async function () {
      await crearUsuario('12', 'cliente', 'propio@perfil-e2e.com');

      await como(await token(`${PREFIJO}12`), 'patch', RUTA_PERFIL)
        .send({ telefono: `${PREFIJO}12`, correo: 'propio@perfil-e2e.com' })
        .expect(200);
    });
  });

  describe('PUT /perfil/contrasena', function () {
    it('con la contraseña actual correcta cambia la contraseña y guarda solo el hash', async function () {
      const usuario = await crearUsuario('13', 'cliente');

      const respuesta = await como(await token(`${PREFIJO}13`), 'put', RUTA_CONTRASENA)
        .send({ contrasenaActual: CONTRASENA, contrasenaNueva: 'clave-nueva-13' })
        .expect(204);

      expect(respuesta.text).toBe('');
      const guardado = await prisma.usuario.findUniqueOrThrow({ where: { id: usuario.id } });
      expect(guardado.contrasenaHash).not.toContain('clave-nueva-13');
      await expect(compare('clave-nueva-13', guardado.contrasenaHash)).resolves.toBe(true);
      expect((await entrar(`${PREFIJO}13`, 'clave-nueva-13')).status).toBe(200);
      expect((await entrar(`${PREFIJO}13`)).status).toBe(401);
    });

    it('con la contraseña actual incorrecta responde 400 y no la cambia', async function () {
      const usuario = await crearUsuario('14', 'encargada');
      const antes = (await prisma.usuario.findUniqueOrThrow({ where: { id: usuario.id } }))
        .contrasenaHash;

      const respuesta = await como(await token(`${PREFIJO}14`), 'put', RUTA_CONTRASENA)
        .send({ contrasenaActual: 'no-es-esta', contrasenaNueva: 'clave-nueva-14' })
        .expect(400);

      expect((respuesta.body as { message: string }).message).toBe(
        'La contraseña actual no es correcta',
      );
      expect(respuesta.text).not.toMatch(/\$2[aby]\$/);
      expect(
        (await prisma.usuario.findUniqueOrThrow({ where: { id: usuario.id } })).contrasenaHash,
      ).toBe(antes);
    });

    it.each([
      [
        { contrasenaActual: CONTRASENA, contrasenaNueva: 'corta' },
        'La contraseña nueva debe tener entre 8 y 72 caracteres',
      ],
      [{ contrasenaActual: CONTRASENA }, 'La contraseña nueva es obligatoria'],
      [{ contrasenaNueva: 'clave-nueva-15' }, 'La contraseña actual es obligatoria'],
    ])('rechaza %j con 400', async function (cuerpo, mensaje) {
      await crearUsuario('15', 'cliente');

      const respuesta = await como(await token(`${PREFIJO}15`), 'put', RUTA_CONTRASENA)
        .send(cuerpo)
        .expect(400);

      expect((respuesta.body as { message: string[] }).message).toContain(mensaje);
    });
  });

  it('las rutas administrativas siguen exigiendo usuarios.gestionar', async function () {
    const cliente = await crearUsuario('16', 'cliente');
    const tokenAcceso = await token(`${PREFIJO}16`);

    await como(tokenAcceso, 'patch', `/api/seguridad/usuarios/${cliente.id}`)
      .send({ correo: 'x@perfil-e2e.com' })
      .expect(403);
    await como(tokenAcceso, 'put', `/api/seguridad/usuarios/${cliente.id}/contrasena`)
      .send({ contrasena: 'clave-nueva-16' })
      .expect(403);
  });
});
