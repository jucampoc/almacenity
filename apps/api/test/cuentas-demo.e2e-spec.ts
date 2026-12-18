import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { CODIGO_ACEPTACIONES_PENDIENTES, type IngresoMfaPendiente } from '@almacenity/tipos';
import {
  CUENTAS_DEMO,
  hashearCuentasDemo,
  sembrarCuentasDemo,
  type CuentaDemoConHash,
} from './../prisma/cuentas-demo';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { borrarEmpresasDePrueba, registrarLimpiezaDeEmpresa } from './borrar-empresa-de-prueba';
import {
  cookieDeSesionCentral,
  ENCABEZADO_MFA,
  entrarCentral,
  peticionCentral,
} from './cuentas-e2e';
import { desactivarMfaAutomatico, reactivarMfaAutomatico } from './mfa-automatico-e2e';
import { clientePropietario, poolPropietario } from './propietario';

const CON_MFA = ['dueno', 'administrador_tienda'];
const TABLAS_VACIAS = [
  'aceptaciones_cuenta',
  'sesiones_cuenta',
  'mfa_totp_cuenta',
  'mfa_passkeys_cuenta',
  'mfa_codigos_recuperacion_cuenta',
  'vinculos_google_cuenta',
];

jest.setTimeout(30_000);

describe('Cuentas de la semilla de demostración (e2e)', function () {
  const codigo = `demo-${randomBytes(5).toString('hex')}`;
  const contrasenas = new Map(
    CUENTAS_DEMO.map(function ({ variable }) {
      return [variable, randomBytes(12).toString('hex')];
    }),
  );
  let app: NestExpressApplication;
  let empresa: number;
  let cuentas: CuentaDemoConHash[];

  function sembrar(datos: CuentaDemoConHash[]) {
    return clientePropietario().$transaction(function (tx) {
      return sembrarCuentasDemo(tx, empresa, datos);
    });
  }

  async function filas(tabla: string): Promise<Record<string, unknown>[]> {
    const { rows } = await poolPropietario().query<Record<string, unknown>>(
      `SELECT * FROM "${tabla}" WHERE empresa_id = $1 ORDER BY id`,
      [empresa],
    );
    return rows;
  }

  beforeAll(async function () {
    desactivarMfaAutomatico();
    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    const { rows } = await poolPropietario().query<{ id: number }>(
      `INSERT INTO empresas (nombre, identificador, subdominio, actualizado_en)
       VALUES ('Empresa de la semilla', $1, $1, now()) RETURNING id`,
      [codigo],
    );
    empresa = rows[0].id;
    cuentas = await hashearCuentasDemo(contrasenas);
    await sembrar(cuentas);
  });

  afterAll(async function () {
    reactivarMfaAutomatico();
    registrarLimpiezaDeEmpresa('DELETE FROM clientes WHERE empresa_id = ANY($1::int[])');
    await borrarEmpresasDePrueba([empresa]);
    await app.close();
  });

  it('crea las cuentas activadas y verificadas, sin aceptaciones, sesiones, factores ni Google', async function () {
    const usuarios = await filas('usuarios');
    expect(usuarios).toHaveLength(CUENTAS_DEMO.length);
    for (const usuario of usuarios) {
      expect(usuario.activo).toBe(true);
      expect(usuario.activada_en).not.toBeNull();
      expect(usuario.correo_verificado_en).not.toBeNull();
      expect(usuario.contrasena_hash).toMatch(/^\$argon2id\$/);
    }
    expect(await filas('clientes')).toHaveLength(1);
    for (const tabla of TABLAS_VACIAS) {
      expect([tabla, await filas(tabla)]).toEqual([tabla, []]);
    }
  });

  it('repetida, aunque cambien las contraseñas, no duplica ni modifica cuentas ni perfiles', async function () {
    const antes = [await filas('usuarios'), await filas('clientes')];
    const resultado = await sembrar(
      cuentas.map(function (cuenta) {
        return { ...cuenta, nombre: 'Otro nombre', contrasenaHash: 'otro-hash' };
      }),
    );
    expect(
      resultado.every(function ({ creada }) {
        return !creada;
      }),
    ).toBe(true);
    expect([await filas('usuarios'), await filas('clientes')]).toEqual(antes);
  });

  it.each(CUENTAS_DEMO)(
    'la cuenta $rol pide las aceptaciones y, si corresponde, el enrolamiento del MFA',
    async function ({ rol, correo, variable }) {
      const contrasena = contrasenas.get(variable) as string;
      const primera = await peticionCentral(app, 'post', '/api/seguridad/entrada').send({
        codigoEmpresa: codigo,
        correo,
        contrasena,
      });
      expect(cookieDeSesionCentral(primera)).toBeNull();

      if (CON_MFA.includes(rol)) {
        expect(primera.status).toBe(200);
        const { mfa } = primera.body as { mfa: IngresoMfaPendiente };
        expect(mfa.requiere).toBe('enrolamiento');
        const estado = await peticionCentral(app, 'get', '/api/seguridad/mfa/ingreso')
          .set(ENCABEZADO_MFA, mfa.token)
          .expect(200);
        expect(estado.body).toMatchObject({ requiere: 'enrolamiento' });
        return;
      }
      expect(primera.status).toBe(409);
      expect(primera.body).toMatchObject({ codigo: CODIGO_ACEPTACIONES_PENDIENTES });
      const aceptada = await entrarCentral(app, codigo, correo, contrasena).expect(200);
      expect(cookieDeSesionCentral(aceptada)).not.toBeNull();
    },
  );
});
