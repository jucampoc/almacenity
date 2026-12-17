import './compra-local';
import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { MENSAJE_TELEFONO_CON_CUENTA, type RespuestaInicioSesion } from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { MENSAJE_TELEFONO_CLIENTE_NO_DISPONIBLE } from './../src/comun/clientes/telefono-cliente';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import type { PrismaClient } from './../src/generated/prisma/client';
import {
  EMPRESA_B,
  HOST_EMPRESA_B,
  limpiarEmpresaB,
  sembrarEmpresaB,
  type SemillaEmpresaB,
} from './aislamiento/semilla-empresa-b';
import { DOMINIO_E2E, hostDeEmpresa } from './dominio-e2e';
import { asignacionDeRol, clientePropietario } from './propietario';
import { huellaDe } from './huella-e2e';

const HOST_A = hostDeEmpresa('principal');
const HOST_B = HOST_EMPRESA_B;
const PREFIJO_TELEFONO = '3990062';
const CONTRASENA_A = 'clave-credenciales-a';
const CONTRASENA_B = 'clave-credenciales-b';
const MENSAJE_CREDENCIALES_INVALIDAS = 'Credenciales inválidas';
const MENSAJE_EMPRESA_INEXISTENTE = 'La empresa no existe';

interface Cuenta {
  telefono: string;
  contrasena: string;
  correo?: string;
}

function telefono(sufijo: string): string {
  return `${PREFIJO_TELEFONO}${sufijo}`;
}

function empresaDelToken(token: string): number {
  const carga = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8')) as {
    empresaId: number;
  };
  return carga.empresaId;
}

function mensaje(cuerpo: unknown): unknown {
  return (cuerpo as { message: unknown }).message;
}

describe('Registro e inicio de sesión resueltos por la empresa del subdominio (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let semilla: SemillaEmpresaB;
  const confiarProxyOriginal = process.env.CONFIAR_PROXY;

  function registrar(host: string | undefined, cuenta: Cuenta, extra: object = {}) {
    const peticion = request(app.getHttpServer()).post('/api/seguridad/registro');
    return (host ? peticion.set('Host', host) : peticion).send({
      nombre: `Credenciales e2e ${cuenta.telefono}`,
      direccion: 'Calle de prueba 1',
      ...cuenta,
      ...extra,
    });
  }

  function entrar(host: string | undefined, cuenta: Cuenta, extra: object = {}) {
    const peticion = request(app.getHttpServer()).post('/api/seguridad/iniciar-sesion');
    return (host ? peticion.set('Host', host) : peticion).send({
      telefono: cuenta.telefono,
      contrasena: cuenta.contrasena,
      ...extra,
    });
  }

  async function usuariosDePrueba(empresaId: number) {
    return prisma.usuario.findMany({
      where: { empresaId, telefono: { startsWith: PREFIJO_TELEFONO } },
      orderBy: { id: 'asc' },
    });
  }

  async function limpiar(): Promise<void> {
    const telefonos = { startsWith: PREFIJO_TELEFONO };
    await prisma.rechazoTelefonoCliente.deleteMany({
      where: { empresaId: EMPRESA_INICIAL_ID },
    });
    await prisma.cliente.deleteMany({
      where: { OR: [{ telefono: telefonos }, { usuario: { telefono: telefonos } }] },
    });
    await prisma.usuario.deleteMany({ where: { telefono: telefonos } });
  }

  async function crearClienteSinUsuario(empresaId: number, numero: string): Promise<number> {
    const cliente = await prisma.cliente.create({
      data: {
        empresaId,
        nombre: `Cliente sin cuenta ${empresaId}`,
        telefono: numero,
        direccion: 'Dirección previa',
      },
    });
    return cliente.id;
  }

  beforeAll(async function () {
    process.env.CONFIAR_PROXY = '0';
    const modulo: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    prisma = clientePropietario();
    await limpiar();
    semilla = await sembrarEmpresaB(prisma);
  });

  afterEach(async function () {
    await limpiar();
    await prisma.empresa.update({ where: { id: semilla.empresaId }, data: { activa: true } });
  });

  afterAll(async function () {
    await limpiarEmpresaB(prisma);
    await app.close();
    process.env.CONFIAR_PROXY = confiarProxyOriginal;
  });

  describe('el mismo teléfono y correo en dos empresas', function () {
    const cuentaA: Cuenta = {
      telefono: telefono('001'),
      contrasena: CONTRASENA_A,
      correo: 'compartido@credenciales.prueba',
    };
    const cuentaB: Cuenta = { ...cuentaA, contrasena: CONTRASENA_B };

    it('se registran como cuentas distintas, cada una en la empresa de su subdominio', async function () {
      const registroA = await registrar(HOST_A, cuentaA).expect(201);
      const registroB = await registrar(HOST_B, cuentaB).expect(201);

      const [usuarioA] = await usuariosDePrueba(EMPRESA_INICIAL_ID);
      const [usuarioB] = await usuariosDePrueba(semilla.empresaId);
      expect(usuarioA).toMatchObject({ telefono: cuentaA.telefono, correo: null });
      expect(usuarioB).toMatchObject({ telefono: cuentaB.telefono, correo: null });
      expect(usuarioA.id).not.toBe(usuarioB.id);
      const sesionA = registroA.body as RespuestaInicioSesion;
      const sesionB = registroB.body as RespuestaInicioSesion;
      expect(sesionA.usuario.id).toBe(usuarioA.id);
      expect(sesionB.usuario.id).toBe(usuarioB.id);
      expect(empresaDelToken(sesionA.tokenAcceso)).toBe(EMPRESA_INICIAL_ID);
      expect(empresaDelToken(sesionB.tokenAcceso)).toBe(semilla.empresaId);
      expect(
        await prisma.cliente.findMany({
          where: { usuarioId: { in: [usuarioA.id, usuarioB.id] } },
          select: { empresaId: true, usuarioId: true },
          orderBy: { usuarioId: 'asc' },
        }),
      ).toEqual([
        { empresaId: EMPRESA_INICIAL_ID, usuarioId: usuarioA.id },
        { empresaId: semilla.empresaId, usuarioId: usuarioB.id },
      ]);
    });

    it('cada subdominio inicia sesión en su propia cuenta y el token lleva su empresa', async function () {
      await registrar(HOST_A, cuentaA).expect(201);
      await registrar(HOST_B, cuentaB).expect(201);
      const [usuarioA] = await usuariosDePrueba(EMPRESA_INICIAL_ID);
      const [usuarioB] = await usuariosDePrueba(semilla.empresaId);

      const sesionA = (await entrar(HOST_A, cuentaA).expect(200)).body as RespuestaInicioSesion;
      const sesionB = (await entrar(HOST_B, cuentaB).expect(200)).body as RespuestaInicioSesion;

      expect(sesionA.usuario.id).toBe(usuarioA.id);
      expect(sesionB.usuario.id).toBe(usuarioB.id);
      expect(empresaDelToken(sesionA.tokenAcceso)).toBe(EMPRESA_INICIAL_ID);
      expect(empresaDelToken(sesionB.tokenAcceso)).toBe(semilla.empresaId);
      const perfilB = await request(app.getHttpServer())
        .get('/api/seguridad/perfil')
        .set('Host', HOST_B)
        .set('Authorization', `Bearer ${sesionB.tokenAcceso}`)
        .expect(200);
      expect(perfilB.body).toMatchObject({ id: usuarioB.id });
    });

    it('la contraseña de una empresa no abre la cuenta de la otra', async function () {
      await registrar(HOST_A, cuentaA).expect(201);
      await registrar(HOST_B, cuentaB).expect(201);

      const cruzadaA = await entrar(HOST_A, cuentaB).expect(401);
      const cruzadaB = await entrar(HOST_B, cuentaA).expect(401);

      expect(mensaje(cruzadaA.body)).toBe(MENSAJE_CREDENCIALES_INVALIDAS);
      expect(mensaje(cruzadaB.body)).toBe(MENSAJE_CREDENCIALES_INVALIDAS);
    });

    it('una cuenta que solo existe en B no inicia sesión desde A ni sin subdominio', async function () {
      await registrar(HOST_B, cuentaB).expect(201);

      await entrar(HOST_A, cuentaB).expect(401);
      await entrar(undefined, cuentaB).expect(401);
      await entrar(HOST_B, cuentaB).expect(200);
    });
  });

  describe('duplicados dentro de una empresa', function () {
    it('el teléfono repetido en la misma empresa responde 409 aunque exista libre en la otra', async function () {
      const cuenta: Cuenta = { telefono: telefono('002'), contrasena: CONTRASENA_A };
      await registrar(HOST_A, cuenta).expect(201);

      const repetido = await registrar(HOST_A, cuenta).expect(409);

      expect(mensaje(repetido.body)).toBe(MENSAJE_TELEFONO_CON_CUENTA);
      expect(await usuariosDePrueba(EMPRESA_INICIAL_ID)).toHaveLength(1);
      expect(await usuariosDePrueba(semilla.empresaId)).toHaveLength(0);
    });

    it('el correo de otra cuenta de la empresa no impide el registro ni se asocia a nadie más (D248)', async function () {
      const ocupado = await prisma.usuario.create({
        data: {
          nombre: 'Credenciales con correo',
          telefono: telefono('003'),
          correo: 'repetido@credenciales.prueba',
          contrasenaHash: 'sin-uso',
          ...(await asignacionDeRol('empacador', semilla.empresaId)),
        },
      });

      await registrar(HOST_B, {
        telefono: telefono('004'),
        contrasena: CONTRASENA_B,
        correo: 'Repetido@Credenciales.PRUEBA',
      }).expect(201);

      const usuarios = await usuariosDePrueba(semilla.empresaId);
      expect(
        usuarios.map(function (usuario) {
          return [usuario.id === ocupado.id, usuario.correo];
        }),
      ).toEqual([
        [true, 'repetido@credenciales.prueba'],
        [false, null],
      ]);
      expect(await usuariosDePrueba(EMPRESA_INICIAL_ID)).toHaveLength(0);
    });

    it('la base rechaza un duplicado por empresa y acepta el mismo valor en otra empresa', async function () {
      const roles = {
        [EMPRESA_INICIAL_ID]: await asignacionDeRol('empacador'),
        [semilla.empresaId]: await asignacionDeRol('empacador', semilla.empresaId),
      };
      const datos = function (empresaId: number, sufijo: string) {
        return {
          nombre: `Directo ${sufijo}`,
          telefono: telefono('005'),
          correo: 'directo@credenciales.prueba',
          contrasenaHash: 'hash',
          ...roles[empresaId],
        };
      };
      await prisma.usuario.create({ data: datos(EMPRESA_INICIAL_ID, 'a') });
      await prisma.usuario.create({ data: datos(semilla.empresaId, 'b') });

      await expect(
        prisma.usuario.create({ data: { ...datos(semilla.empresaId, 'b2'), correo: null } }),
      ).rejects.toMatchObject({ code: 'P2002' });
      await expect(
        prisma.usuario.create({
          data: { ...datos(semilla.empresaId, 'b3'), telefono: telefono('006') },
        }),
      ).rejects.toMatchObject({ code: 'P2002' });
      await prisma.usuario.create({
        data: { ...datos(semilla.empresaId, 'b4'), telefono: telefono('007'), correo: null },
      });
      await prisma.usuario.create({
        data: { ...datos(semilla.empresaId, 'b5'), telefono: telefono('008'), correo: null },
      });
    });
  });

  describe('el registro en una empresa no toca la otra', function () {
    it('registrarse en A con el teléfono de un perfil de A se rechaza sin enlazarlo ni tocar B', async function () {
      const numero = telefono('010');
      const propio = await crearClienteSinUsuario(EMPRESA_INICIAL_ID, numero);
      const ajeno = await crearClienteSinUsuario(semilla.empresaId, numero);

      const respuesta = await registrar(HOST_A, {
        telefono: numero,
        contrasena: CONTRASENA_A,
      }).expect(409);

      expect(mensaje(respuesta.body)).toBe(MENSAJE_TELEFONO_CLIENTE_NO_DISPONIBLE);
      expect(await usuariosDePrueba(EMPRESA_INICIAL_ID)).toHaveLength(0);
      expect(await usuariosDePrueba(semilla.empresaId)).toHaveLength(0);
      expect(
        await prisma.cliente.findMany({
          where: { telefono: numero },
          select: { id: true, usuarioId: true },
          orderBy: { id: 'asc' },
        }),
      ).toEqual(
        [propio, ajeno]
          .sort(function (a, b) {
            return a - b;
          })
          .map(function (id) {
            return { id, usuarioId: null };
          }),
      );
      expect(
        await prisma.rechazoTelefonoCliente.findMany({
          where: {
            telefonoHmac: {
              in: [EMPRESA_INICIAL_ID, semilla.empresaId].map(function (empresaId) {
                return huellaDe(empresaId, numero);
              }),
            },
          },
          select: { empresaId: true, clienteId: true },
        }),
      ).toEqual([{ empresaId: EMPRESA_INICIAL_ID, clienteId: propio }]);
    });

    it('registrarse en B con el teléfono de un perfil de B se rechaza sin enlazarlo ni tocar A', async function () {
      const numero = telefono('011');
      const propio = await crearClienteSinUsuario(semilla.empresaId, numero);
      const ajeno = await crearClienteSinUsuario(EMPRESA_INICIAL_ID, numero);

      const respuesta = await registrar(HOST_B, {
        telefono: numero,
        contrasena: CONTRASENA_B,
      }).expect(409);

      expect(mensaje(respuesta.body)).toBe(MENSAJE_TELEFONO_CLIENTE_NO_DISPONIBLE);
      expect(await usuariosDePrueba(EMPRESA_INICIAL_ID)).toHaveLength(0);
      expect(await usuariosDePrueba(semilla.empresaId)).toHaveLength(0);
      expect(
        await prisma.cliente.findMany({
          where: { telefono: numero },
          select: { id: true, usuarioId: true },
          orderBy: { id: 'asc' },
        }),
      ).toEqual(
        [propio, ajeno]
          .sort(function (a, b) {
            return a - b;
          })
          .map(function (id) {
            return { id, usuarioId: null };
          }),
      );
      expect(
        await prisma.rechazoTelefonoCliente.findMany({
          where: {
            telefonoHmac: {
              in: [EMPRESA_INICIAL_ID, semilla.empresaId].map(function (empresaId) {
                return huellaDe(empresaId, numero);
              }),
            },
          },
          select: { empresaId: true, clienteId: true },
        }),
      ).toEqual([{ empresaId: semilla.empresaId, clienteId: propio }]);
    });
  });

  describe('el cliente no elige la empresa', function () {
    it('un empresaId o un identificador en el cuerpo se rechazan con 400 y no crean nada', async function () {
      const cuenta: Cuenta = { telefono: telefono('020'), contrasena: CONTRASENA_A };

      for (const extra of [
        { empresaId: semilla.empresaId },
        { empresa: EMPRESA_B.identificador },
        { identificador: EMPRESA_B.identificador },
      ]) {
        await registrar(HOST_A, cuenta, extra).expect(400);
        await entrar(HOST_A, cuenta, extra).expect(400);
      }
      expect(await usuariosDePrueba(EMPRESA_INICIAL_ID)).toHaveLength(0);
      expect(await usuariosDePrueba(semilla.empresaId)).toHaveLength(0);
    });

    it('un empresaId en la consulta no cambia la empresa', async function () {
      const cuenta: Cuenta = { telefono: telefono('021'), contrasena: CONTRASENA_A };

      await request(app.getHttpServer())
        .post(`/api/seguridad/registro?empresaId=${semilla.empresaId}`)
        .set('Host', HOST_A)
        .send({ nombre: 'Credenciales e2e consulta', direccion: 'Calle 1', ...cuenta })
        .expect(201);
      await request(app.getHttpServer())
        .post(`/api/seguridad/iniciar-sesion?empresaId=${semilla.empresaId}`)
        .set('Host', HOST_B)
        .send(cuenta)
        .expect(401);

      expect(await usuariosDePrueba(EMPRESA_INICIAL_ID)).toHaveLength(1);
      expect(await usuariosDePrueba(semilla.empresaId)).toHaveLength(0);
    });

    it('encabezados del cliente, incluido X-Forwarded-Host sin proxy de confianza, no cambian la empresa', async function () {
      const cuenta: Cuenta = { telefono: telefono('022'), contrasena: CONTRASENA_A };
      const encabezados = {
        'X-Forwarded-Host': HOST_B,
        'X-Empresa': EMPRESA_B.identificador,
        'X-Empresa-Id': String(semilla.empresaId),
      };

      const registro = await registrar(undefined, cuenta).set('Host', HOST_A).set(encabezados);
      expect(registro.status).toBe(201);
      const enB = await entrar(undefined, cuenta)
        .set('Host', HOST_B)
        .set({
          ...encabezados,
          'X-Forwarded-Host': HOST_A,
          'X-Empresa-Id': String(EMPRESA_INICIAL_ID),
        });
      const enA = await entrar(undefined, cuenta).set('Host', HOST_A).set(encabezados);

      expect(enB.status).toBe(401);
      expect(enA.status).toBe(200);
      expect(empresaDelToken((enA.body as RespuestaInicioSesion).tokenAcceso)).toBe(
        EMPRESA_INICIAL_ID,
      );
      expect(await usuariosDePrueba(EMPRESA_INICIAL_ID)).toHaveLength(1);
      expect(await usuariosDePrueba(semilla.empresaId)).toHaveLength(0);
    });
  });

  describe('empresa inexistente o inactiva', function () {
    it.each([[`desconocida.${DOMINIO_E2E}`], [DOMINIO_E2E], [`otra.${HOST_A}`]])(
      '%s responde 404 en registro e inicio de sesión sin crear cuentas',
      async function (host) {
        const cuenta: Cuenta = { telefono: telefono('030'), contrasena: CONTRASENA_A };

        const registro = await registrar(host, cuenta).expect(404);
        const sesion = await entrar(host, cuenta).expect(404);

        expect(mensaje(registro.body)).toBe(MENSAJE_EMPRESA_INEXISTENTE);
        expect(mensaje(sesion.body)).toBe(MENSAJE_EMPRESA_INEXISTENTE);
        expect(await prisma.usuario.count({ where: { telefono: cuenta.telefono } })).toBe(0);
      },
    );

    it('una empresa inactiva responde 404 aunque la cuenta y la contraseña sean válidas', async function () {
      const cuenta: Cuenta = { telefono: telefono('031'), contrasena: CONTRASENA_B };
      await registrar(HOST_B, cuenta).expect(201);
      await prisma.empresa.update({ where: { id: semilla.empresaId }, data: { activa: false } });

      const sesion = await entrar(HOST_B, cuenta).expect(404);
      const registro = await registrar(HOST_B, { ...cuenta, telefono: telefono('032') }).expect(
        404,
      );

      expect(mensaje(sesion.body)).toBe(MENSAJE_EMPRESA_INEXISTENTE);
      expect(mensaje(registro.body)).toBe(MENSAJE_EMPRESA_INEXISTENTE);
      expect(await usuariosDePrueba(semilla.empresaId)).toHaveLength(1);
    });
  });

  describe('comportamiento existente de la empresa local', function () {
    it('sin subdominio, el registro y el inicio de sesión usan la empresa de EMPRESA_PUBLICA_LOCAL', async function () {
      const cuenta: Cuenta = { telefono: telefono('040'), contrasena: CONTRASENA_A };

      const registro = await registrar(undefined, cuenta).expect(201);
      const sesion = await entrar(undefined, cuenta).expect(200);
      const conSubdominio = await entrar(HOST_A, cuenta).expect(200);

      expect(empresaDelToken((registro.body as RespuestaInicioSesion).tokenAcceso)).toBe(
        EMPRESA_INICIAL_ID,
      );
      expect((sesion.body as RespuestaInicioSesion).usuario.id).toBe(
        (conSubdominio.body as RespuestaInicioSesion).usuario.id,
      );
    });

    it('los usuarios de la semilla de A siguen iniciando sesión con y sin subdominio', async function () {
      const dueno: Cuenta = {
        telefono: process.env.SEMILLA_DUENO_TELEFONO as string,
        contrasena: process.env.SEMILLA_DUENO_CONTRASENA as string,
      };

      const sinHost = await entrar(undefined, dueno).expect(200);
      await entrar(HOST_A, dueno).expect(200);
      await entrar(HOST_B, dueno).expect(401);

      expect(empresaDelToken((sinHost.body as RespuestaInicioSesion).tokenAcceso)).toBe(
        EMPRESA_INICIAL_ID,
      );
    });
  });
});
