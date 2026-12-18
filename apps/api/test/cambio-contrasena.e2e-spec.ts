import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { IngresoMfaPendiente } from '@almacenity/tipos';
import type { RolDeSemilla } from './../prisma/roles-predeterminados';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import {
  hashearContrasenaCuenta,
  verificarContrasenaCuenta,
} from './../src/seguridad/contrasenas/contrasena-cuenta';
import { MENSAJE_CONTRASENA_ACTUAL_INCORRECTA } from './../src/seguridad/cuentas/mensajes-cuentas';
import {
  generarIdentificadorSesionCuenta,
  hashDeSesionCuenta,
} from './../src/seguridad/sesiones/reglas-sesiones';
import { borrarEmpresasDePrueba } from './borrar-empresa-de-prueba';
import {
  aceptarTextosE2e,
  cookieDeSesionCentral,
  ENCABEZADO_MFA,
  enrolarTotp,
  entrarCentral,
  peticionCentral,
  type SesionCentral,
} from './cuentas-e2e';
import { desactivarMfaAutomatico, reactivarMfaAutomatico } from './mfa-automatico-e2e';
import { asignacionDeRol, clientePropietario, poolPropietario } from './propietario';

const RUTA = '/api/seguridad/perfil/contrasena';
const RUTA_PERFIL = '/api/seguridad/perfil';
const CLAVE = 'clave-cambio-e2e-1';
const CLAVE_NUEVA = 'clave-cambio-e2e-2';
const ROLES: [RolDeSemilla, boolean][] = [
  ['dueno', true],
  ['administrador_tienda', true],
  ['desarrollador', true],
  ['encargada', false],
  ['empleado', false],
  ['cliente', false],
];
const CON_MFA = ROLES.filter(function ([, conMfa]) {
  return conMfa;
});

interface Cuenta {
  id: number;
  correo: string;
  codigo: string;
}

jest.setTimeout(30_000);

describe('Cambio de contraseña con la sesión central, D253 (e2e)', function () {
  const creadas: number[] = [];
  const codigos: Record<number, string> = {};
  const almacenAnterior = process.env.LIMITES_PLATAFORMA_ALMACEN;
  let app: NestExpressApplication;
  let hash: string;
  let empresa: number;
  let vecina: number;
  let telefonos = 0;

  async function crearEmpresa(): Promise<number> {
    const codigo = `cambio-${randomBytes(5).toString('hex')}`;
    const { rows } = await poolPropietario().query<{ id: number }>(
      `INSERT INTO empresas (nombre, identificador, subdominio, actualizado_en)
       VALUES ('Empresa de cambio', $1, $1, now()) RETURNING id`,
      [codigo],
    );
    creadas.push(rows[0].id);
    codigos[rows[0].id] = codigo;
    return rows[0].id;
  }

  async function crearCuenta(
    rol: RolDeSemilla,
    empresaId = empresa,
    correo = `cuenta.${randomBytes(5).toString('hex')}@prueba.co`,
  ): Promise<Cuenta> {
    telefonos += 1;
    const { id } = await clientePropietario().usuario.create({
      data: {
        nombre: 'Cuenta ficticia de cambio',
        telefono: `3990253${String(telefonos).padStart(3, '0')}`,
        correo,
        ...(await asignacionDeRol(rol, empresaId)),
        contrasenaHash: hash,
      },
    });
    await poolPropietario().query(
      'UPDATE usuarios SET correo_verificado_en = now() WHERE id = $1',
      [id],
    );
    return { id, correo, codigo: codigos[empresaId] };
  }

  async function ingresoPendiente(cuenta: Cuenta): Promise<string> {
    const entrada = await entrarCentral(app, cuenta.codigo, cuenta.correo, CLAVE).expect(200);
    expect(cookieDeSesionCentral(entrada)).toBeNull();
    return (entrada.body as { mfa: IngresoMfaPendiente }).mfa.token;
  }

  async function abrir(cuenta: Cuenta, conMfa: boolean): Promise<SesionCentral> {
    const respuesta = conMfa
      ? (await enrolarTotp(app, await ingresoPendiente(cuenta))).respuesta
      : await entrarCentral(app, cuenta.codigo, cuenta.correo, CLAVE).expect(200);
    return { cookie: cookieDeSesionCentral(respuesta) as string, codigoEmpresa: cuenta.codigo };
  }

  function cambiar(sesion?: SesionCentral, cambios: object = {}) {
    return peticionCentral(app, 'put', RUTA, sesion).send({
      contrasenaActual: CLAVE,
      contrasenaNueva: CLAVE_NUEVA,
      ...cambios,
    });
  }

  async function hashDe({ id }: Cuenta): Promise<string> {
    const { rows } = await poolPropietario().query<{ hash: string }>(
      'SELECT contrasena_hash AS hash FROM usuarios WHERE id = $1',
      [id],
    );
    return rows[0].hash;
  }

  async function sesionSinMfa(cuenta: Cuenta, cookie: string): Promise<SesionCentral> {
    const identificador = generarIdentificadorSesionCuenta();
    await poolPropietario().query(
      `INSERT INTO sesiones_cuenta
         (empresa_id, usuario_id, identificador_hash, version_credencial, vence_en)
       SELECT empresa_id, id, $2, version_credencial, CURRENT_TIMESTAMP + interval '12 hours'
       FROM usuarios WHERE id = $1`,
      [cuenta.id, hashDeSesionCuenta(identificador)],
    );
    return { cookie: `${cookie.split('=')[0]}=${identificador}`, codigoEmpresa: cuenta.codigo };
  }

  beforeAll(async function () {
    desactivarMfaAutomatico();
    process.env.LIMITES_PLATAFORMA_ALMACEN = 'postgresql';
    hash = await hashearContrasenaCuenta(CLAVE);
    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    empresa = await crearEmpresa();
    vecina = await crearEmpresa();
  });

  beforeEach(async function () {
    await poolPropietario().query('DELETE FROM limites_plataforma');
  });

  afterAll(async function () {
    reactivarMfaAutomatico();
    if (almacenAnterior === undefined) {
      delete process.env.LIMITES_PLATAFORMA_ALMACEN;
    } else {
      process.env.LIMITES_PLATAFORMA_ALMACEN = almacenAnterior;
    }
    await poolPropietario().query('DELETE FROM limites_plataforma');
    await borrarEmpresasDePrueba(creadas);
    await app.close();
  });

  it.each(ROLES)(
    'la cuenta %s (MFA: %s) cambia solo su contraseña y pierde la sesión actual',
    async function (rol, conMfa) {
      const cuenta = await crearCuenta(rol);
      const homonima = await crearCuenta('encargada', vecina, cuenta.correo);
      const sesion = await abrir(cuenta, conMfa);
      const deHomonima = await abrir(homonima, false);

      const respuesta = await cambiar(sesion).expect(204);

      expect(respuesta.text).toBe('');
      const guardado = await hashDe(cuenta);
      expect(guardado.startsWith('$argon2id$')).toBe(true);
      expect((await verificarContrasenaCuenta(CLAVE_NUEVA, guardado)).valida).toBe(true);
      await peticionCentral(app, 'get', RUTA_PERFIL, sesion).expect(401);
      await entrarCentral(app, cuenta.codigo, cuenta.correo, CLAVE).expect(401);
      await entrarCentral(app, cuenta.codigo, cuenta.correo, CLAVE_NUEVA).expect(200);
      expect(await hashDe(homonima)).toBe(hash);
      await peticionCentral(app, 'get', RUTA_PERFIL, deHomonima).expect(200);
    },
  );

  it.each(CON_MFA)(
    'la cuenta %s no llega sin completar el MFA: ni con el ingreso pendiente ni con una sesión sin factor',
    async function (rol) {
      const cuenta = await crearCuenta(rol);
      await aceptarTextosE2e(cuenta.id);
      const token = await ingresoPendiente(cuenta);
      await cambiar().set(ENCABEZADO_MFA, token).expect(401);

      const { respuesta } = await enrolarTotp(app, token);
      const sesion = {
        cookie: cookieDeSesionCentral(respuesta) as string,
        codigoEmpresa: cuenta.codigo,
      };
      await cambiar(await sesionSinMfa(cuenta, sesion.cookie)).expect(401);

      expect(await hashDe(cuenta)).toBe(hash);
      await cambiar(sesion).expect(204);
    },
  );

  it('rechaza una petición sin sesión, con la de otra empresa, desde otro origen o con la sesión cerrada o vencida', async function () {
    const cuenta = await crearCuenta('encargada');
    const sesion = await abrir(cuenta, false);
    await cambiar().expect(401);
    await cambiar({ cookie: '', codigoEmpresa: cuenta.codigo }).expect(401);
    await cambiar({ ...sesion, codigoEmpresa: codigos[vecina] }).expect(401);
    await cambiar(sesion).set('Origin', 'https://otro.prueba').expect(403);

    const cerrada = await abrir(cuenta, false);
    await peticionCentral(app, 'post', '/api/seguridad/sesiones/cerrar-actual', cerrada).expect(
      204,
    );
    await cambiar(cerrada).expect(401);

    await poolPropietario().query(`
      DO $$ BEGIN
        ALTER TABLE sesiones_cuenta DISABLE TRIGGER USER;
        UPDATE sesiones_cuenta SET creada_en = creada_en - interval '13 hours',
          ultima_actividad_en = ultima_actividad_en - interval '13 hours',
          vence_en = vence_en - interval '13 hours' WHERE usuario_id = ${cuenta.id};
        ALTER TABLE sesiones_cuenta ENABLE TRIGGER USER;
      END $$`);
    await cambiar(sesion).expect(401);
    expect(await hashDe(cuenta)).toBe(hash);
  });

  it.each([
    [{ contrasenaActual: 'no-es-esta' }, MENSAJE_CONTRASENA_ACTUAL_INCORRECTA],
    [{ contrasenaNueva: 'corta' }, 'La contraseña nueva debe tener entre 8 y 72 caracteres'],
    [{ contrasenaNueva: undefined }, 'La contraseña nueva es obligatoria'],
    [{ contrasenaActual: undefined }, 'La contraseña actual es obligatoria'],
  ])('con %j responde 400, conserva la sesión y no cambia nada', async function (cambios, mensaje) {
    const cuenta = await crearCuenta('empleado');
    const sesion = await abrir(cuenta, false);

    const respuesta = await cambiar(sesion, cambios).expect(400);

    expect([(respuesta.body as { message: string | string[] }).message].flat()).toContain(mensaje);
    expect(respuesta.text).not.toMatch(/\$2[aby]\$|\$argon2/);
    expect(await hashDe(cuenta)).toBe(hash);
    await peticionCentral(app, 'get', RUTA_PERFIL, sesion).expect(200);
  });
});
