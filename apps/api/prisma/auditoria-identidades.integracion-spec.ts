import { randomBytes } from 'node:crypto';
import { config } from 'dotenv';
import pg from 'pg';
import {
  auditarIdentidades,
  ErrorAuditoria,
  MENSAJES_AUDITORIA,
  OPCIONES_SOLO_LECTURA,
} from './auditoria-identidades';
import {
  destinoDe,
  motivoDeRechazo,
  VARIABLE_CONEXION,
  VARIABLES_EXCLUIDAS,
} from './conexion-auditoria-identidades';

const VARIABLE_ADMIN = 'AUDITORIA_DESECHABLE_URL_ADMIN';
const SUFIJO = randomBytes(4).toString('hex');
const BASE = `auditoria_desechable_${SUFIJO}`;
const CLAVE = randomBytes(16).toString('hex');
const ROLES = {
  valido: `auditor_valido_${SUFIJO}`,
  superusuario: `auditor_super_${SUFIJO}`,
  escritura: `auditor_escritura_${SUFIJO}`,
  sinBypass: `auditor_sin_bypass_${SUFIJO}`,
  sinLectura: `auditor_sin_lectura_${SUFIJO}`,
};
const ATRIBUTOS: Record<keyof typeof ROLES, string> = {
  valido: 'NOSUPERUSER BYPASSRLS',
  superusuario: 'SUPERUSER',
  escritura: 'NOSUPERUSER BYPASSRLS',
  sinBypass: 'NOSUPERUSER NOBYPASSRLS',
  sinLectura: 'NOSUPERUSER BYPASSRLS',
};
const CUENTAS_FICTICIAS = [
  [1, 1, 'dueno', true, '3005550101', 'prueba.uno@ejemplo.invalid'],
  [2, 2, 'empleado', true, '300 555 0101', ' Prueba.Uno@Ejemplo.invalid'],
  [3, 2, 'cliente', false, '+1 202 555 0100', null],
  [4, 3, 'empleado', true, '+12025550100', 'prueba.dos@ejemplo.invalid'],
  [5, 3, 'empleado', true, '57300555', null],
  [6, 1, 'cliente', true, '+573005550199', 'prueba.tres@ejemplo.invalid'],
] as const;

function servidorDe(url: string | undefined): string | null {
  const destino = url ? destinoDe(url) : null;
  return destino ? destino.slice(0, destino.lastIndexOf('/')) : null;
}

function urlAdministracion(): string {
  const url = process.env[VARIABLE_ADMIN];
  if (!url) {
    throw new Error(
      `Define ${VARIABLE_ADMIN}: ejecuta npm run test:auditoria-identidades desde la raíz, que crea un PostgreSQL desechable.`,
    );
  }
  const archivo: Record<string, string> = {};
  config({ processEnv: archivo, quiet: true });
  const servidor = servidorDe(url);
  for (const variable of VARIABLES_EXCLUIDAS) {
    for (const valor of [process.env[variable], archivo[variable]]) {
      if (servidor === null || servidorDe(valor) === servidor) {
        throw new Error(
          `El servidor desechable coincide con el de ${variable}; la prueba se detiene.`,
        );
      }
    }
  }
  return url;
}

function urlDe(base: string, usuario?: string): string {
  const direccion = new URL(urlAdministracion());
  direccion.pathname = `/${base}`;
  if (usuario) {
    direccion.username = usuario;
    direccion.password = CLAVE;
  }
  return direccion.toString();
}

async function conCliente<T>(
  url: string,
  opciones: string | undefined,
  operacion: (cliente: pg.Client) => Promise<T>,
): Promise<T> {
  const cliente = new pg.Client({ connectionString: url, options: opciones });
  await cliente.connect();
  try {
    return await operacion(cliente);
  } finally {
    await cliente.end();
  }
}

function auditarComo(rol: keyof typeof ROLES) {
  return conCliente(urlDe(BASE, ROLES[rol]), OPCIONES_SOLO_LECTURA, auditarIdentidades);
}

async function huella(): Promise<string> {
  return conCliente(urlDe(BASE), undefined, async function (cliente) {
    const filas = await cliente.query<{ huella: string }>(
      `SELECT md5(string_agg(u::text, '|' ORDER BY id)) AS huella FROM public.usuarios u`,
    );
    return filas.rows[0].huella;
  });
}

describe('auditoría de identidades en un PostgreSQL desechable (D89, D94)', function () {
  beforeAll(async function () {
    await conCliente(urlAdministracion(), undefined, async function (cliente) {
      await cliente.query(`CREATE DATABASE "${BASE}"`);
      for (const clave of Object.keys(ROLES) as (keyof typeof ROLES)[]) {
        await cliente.query(
          `CREATE ROLE "${ROLES[clave]}" LOGIN ${ATRIBUTOS[clave]} PASSWORD '${CLAVE}'`,
        );
      }
    });
    await conCliente(urlDe(BASE), undefined, async function (cliente) {
      await cliente.query(`CREATE TABLE public.usuarios (
        id integer PRIMARY KEY, empresa_id integer NOT NULL, clase text NOT NULL,
        activo boolean NOT NULL, telefono text NOT NULL, correo text)`);
      for (const fila of CUENTAS_FICTICIAS) {
        await cliente.query(
          'INSERT INTO public.usuarios (id, empresa_id, clase, activo, telefono, correo) VALUES ($1, $2, $3, $4, $5, $6)',
          [...fila],
        );
      }
      await cliente.query('ALTER TABLE public.usuarios ENABLE ROW LEVEL SECURITY');
      await cliente.query('ALTER TABLE public.usuarios FORCE ROW LEVEL SECURITY');
      await cliente.query(
        'CREATE POLICY solo_empresa_uno ON public.usuarios USING (empresa_id = 1)',
      );
      await cliente.query('REVOKE ALL ON public.usuarios FROM PUBLIC');
      for (const rol of [ROLES.valido, ROLES.escritura, ROLES.sinBypass]) {
        await cliente.query(`GRANT SELECT ON public.usuarios TO "${rol}"`);
      }
      await cliente.query(`GRANT INSERT, UPDATE ON public.usuarios TO "${ROLES.escritura}"`);
    });
  });

  afterAll(async function () {
    if (!process.env[VARIABLE_ADMIN]) {
      return;
    }
    await conCliente(urlAdministracion(), undefined, async function (cliente) {
      await cliente.query(`DROP DATABASE IF EXISTS "${BASE}" WITH (FORCE)`);
      for (const rol of Object.values(ROLES)) {
        await cliente.query(`DROP ROLE IF EXISTS "${rol}"`);
      }
    });
  });

  it('un rol NOSUPERUSER con BYPASSRLS y solo SELECT lee todas las filas, solo de usuarios', async function () {
    const antes = await huella();

    const { baseDeDatos, resultado } = await auditarComo('valido');

    expect(baseDeDatos).toBe(BASE);
    expect(resultado.revisado).toEqual({ empresas: 3, usuarios: 6, usuariosConCorreo: 4 });
    expect(resultado.telefonos.clasificacion).toEqual({
      internacional: 3,
      nacional_candidato_57: 2,
      formato_no_reconocido: 1,
    });
    expect(resultado.telefonos.conflictosConfirmados).toHaveLength(1);
    expect(resultado.telefonos.conflictosConfirmados[0]).toMatchObject({ empresas: [2, 3] });
    expect(resultado.telefonos.posiblesConflictos).toHaveLength(1);
    expect(resultado.correos.conflictosConfirmados).toHaveLength(1);
    expect(JSON.stringify(resultado)).not.toMatch(/5550101|2025550100|prueba\.uno|ejemplo/);
    expect(await huella()).toBe(antes);
  });

  it('la copia no necesita la tabla empresas', async function () {
    await conCliente(urlDe(BASE), undefined, async function (cliente) {
      const filas = await cliente.query<{ tabla: string | null }>(
        "SELECT to_regclass('public.empresas')::text AS tabla",
      );
      expect(filas.rows[0].tabla).toBeNull();
    });
  });

  it.each([
    ['superusuario', MENSAJES_AUDITORIA.superusuario],
    ['escritura', MENSAJES_AUDITORIA.conEscritura],
    ['sinLectura', MENSAJES_AUDITORIA.sinLectura],
    ['sinBypass', MENSAJES_AUDITORIA.sinBypassRls],
  ] as const)('rechaza el rol %s antes de leer datos', async function (rol, mensaje) {
    await expect(auditarComo(rol)).rejects.toThrow(new ErrorAuditoria(mensaje));
  });

  it('con row_security=off, RLS produce un error en lugar de ocultar filas', async function () {
    const visibles = await conCliente(
      urlDe(BASE, ROLES.sinBypass),
      undefined,
      async function (cliente) {
        const filas = await cliente.query<{ total: number }>(
          'SELECT count(*)::int AS total FROM public.usuarios',
        );
        return filas.rows[0].total;
      },
    );
    expect(visibles).toBeLessThan(CUENTAS_FICTICIAS.length);

    await expect(
      conCliente(urlDe(BASE, ROLES.sinBypass), OPCIONES_SOLO_LECTURA, function (cliente) {
        return cliente.query('SELECT count(*) FROM public.usuarios');
      }),
    ).rejects.toMatchObject({ code: '42501' });
  });

  it('la sesión de la auditoría bloquea escrituras aunque el rol tenga permisos', async function () {
    const antes = await huella();

    for (const sql of [
      "INSERT INTO public.usuarios VALUES (99, 9, 'empleado', true, '+19995550000', null)",
      "UPDATE public.usuarios SET telefono = '+19995550001' WHERE id = 1",
    ]) {
      await expect(
        conCliente(urlDe(BASE, ROLES.escritura), OPCIONES_SOLO_LECTURA, function (cliente) {
          return cliente.query(sql);
        }),
      ).rejects.toMatchObject({ code: '25006' });
    }
    await expect(
      conCliente(urlDe(BASE, ROLES.valido), OPCIONES_SOLO_LECTURA, function (cliente) {
        return cliente.query('CREATE TABLE public.intrusa (id integer)');
      }),
    ).rejects.toMatchObject({ code: '25006' });
    expect(await huella()).toBe(antes);
  });

  it('rechaza una conexión que apunta a la misma base que una conexión del proyecto', function () {
    const copia = urlDe(BASE, ROLES.valido);

    expect(motivoDeRechazo({ [VARIABLE_CONEXION]: copia }, {})).toBeNull();
    expect(
      motivoDeRechazo({ [VARIABLE_CONEXION]: copia, DATABASE_URL_E2E: urlDe(BASE) }, {}),
    ).toContain('DATABASE_URL_E2E');
  });
});
