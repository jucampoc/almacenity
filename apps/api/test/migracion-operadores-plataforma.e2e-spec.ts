import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { DatabaseError, PoolClient } from 'pg';
import { poolPropietario } from './propietario';

const MIGRACION = resolve(
  __dirname,
  '..',
  'prisma',
  'migrations',
  '20261223120000_operadores_plataforma',
  'migration.sql',
);
const HASH_VALIDO = '$argon2id$v=19$m=19456,t=2,p=1$c2FsLWRlLXBydWViYQ$aGFzaC1kZS1wcnVlYmE';

interface Columna {
  columna: string;
  tipo: string;
  nula: boolean;
  omision: string | null;
}

async function conTransaccionRevertida<T>(operacion: (cliente: PoolClient) => Promise<T>) {
  const cliente = await poolPropietario().connect();
  await cliente.query('BEGIN');
  try {
    return await operacion(cliente);
  } finally {
    await cliente.query('ROLLBACK');
    cliente.release();
  }
}

async function errorDe(cliente: PoolClient, sentencia: string, valores: unknown[] = []) {
  await cliente.query('SAVEPOINT intento');
  try {
    await cliente.query(sentencia, valores);
  } catch (error) {
    await cliente.query('ROLLBACK TO SAVEPOINT intento');
    const fallo = error as DatabaseError;
    return { codigo: fallo.code, restriccion: fallo.constraint ?? fallo.message };
  }
  await cliente.query('RELEASE SAVEPOINT intento');
  throw new Error(`La sentencia debía fallar: ${sentencia}`);
}

function insertar(nombre: string, correo: string, hash = HASH_VALIDO, version = 1) {
  return [
    `INSERT INTO operadores_plataforma (nombre, correo, contrasena_hash, version_credencial, actualizado_en)
     VALUES ($1, $2, $3, $4, now()) RETURNING id`,
    [nombre, correo, hash, version],
  ] as const;
}

describe('Migración de operadores de plataforma (e2e)', function () {
  it('crea la tabla global con las columnas mínimas, sin empresa_id', async function () {
    const columnas = await conTransaccionRevertida(async function (cliente) {
      const { rows } = await cliente.query<Columna>(
        `SELECT column_name AS "columna", data_type AS "tipo", is_nullable = 'YES' AS "nula",
                column_default AS "omision"
         FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'operadores_plataforma'
         ORDER BY ordinal_position`,
      );
      return rows;
    });

    expect(columnas).toEqual([
      {
        columna: 'id',
        tipo: 'integer',
        nula: false,
        omision: "nextval('operadores_plataforma_id_seq'::regclass)",
      },
      { columna: 'nombre', tipo: 'text', nula: false, omision: null },
      { columna: 'correo', tipo: 'text', nula: false, omision: null },
      {
        columna: 'correo_verificado_en',
        tipo: 'timestamp with time zone',
        nula: true,
        omision: null,
      },
      { columna: 'contrasena_hash', tipo: 'text', nula: false, omision: null },
      { columna: 'activo', tipo: 'boolean', nula: false, omision: 'true' },
      { columna: 'version_credencial', tipo: 'integer', nula: false, omision: '1' },
      {
        columna: 'creado_en',
        tipo: 'timestamp with time zone',
        nula: false,
        omision: 'CURRENT_TIMESTAMP',
      },
      { columna: 'actualizado_en', tipo: 'timestamp with time zone', nula: false, omision: null },
      { columna: 'permisos', tipo: 'ARRAY', nula: false, omision: 'ARRAY[]::text[]' },
    ]);
  });

  it('tiene llave primaria, índice único del correo y las restricciones de formato', async function () {
    const resultado = await conTransaccionRevertida(async function (cliente) {
      const restricciones = await cliente.query<{ nombre: string; tipo: string }>(
        `SELECT conname AS "nombre", contype::text AS "tipo"
         FROM pg_constraint WHERE conrelid = 'operadores_plataforma'::regclass
         ORDER BY conname`,
      );
      const indices = await cliente.query<{ nombre: string; definicion: string }>(
        `SELECT indexname AS "nombre", indexdef AS "definicion"
         FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'operadores_plataforma'
         ORDER BY indexname`,
      );
      return { restricciones: restricciones.rows, indices: indices.rows };
    });

    expect(resultado.restricciones).toEqual([
      { nombre: 'operadores_plataforma_avisos_separado_check', tipo: 'c' },
      { nombre: 'operadores_plataforma_cierre_separado_check', tipo: 'c' },
      { nombre: 'operadores_plataforma_cola_separada_check', tipo: 'c' },
      { nombre: 'operadores_plataforma_contrasena_hash_check', tipo: 'c' },
      { nombre: 'operadores_plataforma_correo_check', tipo: 'c' },
      { nombre: 'operadores_plataforma_dominios_exclusivo_check', tipo: 'c' },
      { nombre: 'operadores_plataforma_nombre_check', tipo: 'c' },
      { nombre: 'operadores_plataforma_permisos_check', tipo: 'c' },
      { nombre: 'operadores_plataforma_pkey', tipo: 'p' },
      { nombre: 'operadores_plataforma_recuperacion_separada_check', tipo: 'c' },
      { nombre: 'operadores_plataforma_soporte_separado_check', tipo: 'c' },
      { nombre: 'operadores_plataforma_suscripcion_separada_check', tipo: 'c' },
      { nombre: 'operadores_plataforma_version_credencial_check', tipo: 'c' },
    ]);
    expect(resultado.indices).toEqual([
      {
        nombre: 'operadores_plataforma_correo_key',
        definicion:
          'CREATE UNIQUE INDEX operadores_plataforma_correo_key ON public.operadores_plataforma USING btree (correo)',
      },
      {
        nombre: 'operadores_plataforma_pkey',
        definicion:
          'CREATE UNIQUE INDEX operadores_plataforma_pkey ON public.operadores_plataforma USING btree (id)',
      },
    ]);
  });

  it('no tiene RLS y es propiedad del rol de migraciones, igual que su secuencia', async function () {
    const resultado = await conTransaccionRevertida(async function (cliente) {
      const { rows } = await cliente.query<{
        objeto: string;
        rls: boolean;
        forzado: boolean;
        propietario: string;
        politicas: number;
      }>(
        `SELECT c.relname AS "objeto", c.relrowsecurity AS "rls", c.relforcerowsecurity AS "forzado",
                pg_get_userbyid(c.relowner) AS "propietario",
                (SELECT count(*)::int FROM pg_policy p WHERE p.polrelid = c.oid) AS "politicas"
         FROM pg_class c
         WHERE c.oid IN ('operadores_plataforma'::regclass, 'operadores_plataforma_id_seq'::regclass)
         ORDER BY c.relname`,
      );
      const actual = await cliente.query<{ rol: string }>('SELECT current_user::text AS "rol"');
      return { objetos: rows, migraciones: actual.rows[0].rol };
    });

    expect(resultado.objetos).toEqual([
      {
        objeto: 'operadores_plataforma',
        rls: false,
        forzado: false,
        propietario: resultado.migraciones,
        politicas: 0,
      },
      {
        objeto: 'operadores_plataforma_id_seq',
        rls: false,
        forzado: false,
        propietario: resultado.migraciones,
        politicas: 0,
      },
    ]);
  });

  it('acepta un operador válido con valores por omisión y rechaza datos fuera de formato', async function () {
    const resultado = await conTransaccionRevertida(async function (cliente) {
      const [sentencia, valores] = insertar('Operador de prueba', 'operador.migracion@prueba.co');
      const creado = await cliente.query<{
        id: number;
        activo: boolean;
        version: number;
        verificado: Date | null;
      }>(
        `${sentencia.replace('RETURNING id', '')}
         RETURNING id, activo, version_credencial AS "version", correo_verificado_en AS "verificado"`,
        [...valores],
      );
      const errores = [];
      for (const [nombre, correo, hash, version] of [
        [' Operador', 'otro.migracion@prueba.co', HASH_VALIDO, 1],
        ['', 'otro.migracion@prueba.co', HASH_VALIDO, 1],
        ['Operador', 'Mayusculas@prueba.co', HASH_VALIDO, 1],
        ['Operador', ' espacios@prueba.co', HASH_VALIDO, 1],
        ['Operador', 'sin-arroba.prueba.co', HASH_VALIDO, 1],
        ['Operador', 'otro.migracion@prueba.co', '$2b$12$hashdebcrypt', 1],
        ['Operador', 'otro.migracion@prueba.co', 'texto-plano', 1],
        ['Operador', 'otro.migracion@prueba.co', HASH_VALIDO, 0],
        ['Operador', 'operador.migracion@prueba.co', HASH_VALIDO, 1],
      ] as const) {
        const [otraSentencia, otrosValores] = insertar(nombre, correo, hash, version);
        errores.push(await errorDe(cliente, otraSentencia, [...otrosValores]));
      }
      return { creado: creado.rows[0], errores };
    });

    expect(Number.isInteger(resultado.creado.id)).toBe(true);
    expect(resultado.creado).toEqual({
      id: resultado.creado.id,
      activo: true,
      version: 1,
      verificado: null,
    });
    expect(resultado.errores).toEqual([
      { codigo: '23514', restriccion: 'operadores_plataforma_nombre_check' },
      { codigo: '23514', restriccion: 'operadores_plataforma_nombre_check' },
      { codigo: '23514', restriccion: 'operadores_plataforma_correo_check' },
      { codigo: '23514', restriccion: 'operadores_plataforma_correo_check' },
      { codigo: '23514', restriccion: 'operadores_plataforma_correo_check' },
      { codigo: '23514', restriccion: 'operadores_plataforma_contrasena_hash_check' },
      { codigo: '23514', restriccion: 'operadores_plataforma_contrasena_hash_check' },
      { codigo: '23514', restriccion: 'operadores_plataforma_version_credencial_check' },
      { codigo: '23505', restriccion: 'operadores_plataforma_correo_key' },
    ]);
  });

  it('el id es estable: no se puede cambiar y la secuencia no lo reutiliza', async function () {
    const resultado = await conTransaccionRevertida(async function (cliente) {
      const [sentencia, valores] = insertar('Operador estable', 'estable.migracion@prueba.co');
      const primero = (await cliente.query<{ id: number }>(sentencia, [...valores])).rows[0].id;
      const cambio = await errorDe(
        cliente,
        'UPDATE operadores_plataforma SET id = id + 1000 WHERE id = $1',
        [primero],
      );
      await cliente.query('DELETE FROM operadores_plataforma WHERE id = $1', [primero]);
      const [otraSentencia, otrosValores] = insertar('Operador nuevo', 'nuevo.migracion@prueba.co');
      const segundo = (await cliente.query<{ id: number }>(otraSentencia, [...otrosValores]))
        .rows[0].id;
      const actualizacion = await cliente.query(
        "UPDATE operadores_plataforma SET nombre = 'Renombrado', version_credencial = 2 WHERE id = $1",
        [segundo],
      );
      return { primero, segundo, cambio, actualizadas: actualizacion.rowCount };
    });

    expect(resultado.cambio).toEqual({
      codigo: '23514',
      restriccion: 'operadores_plataforma_id_inmutable',
    });
    expect(resultado.segundo).toBeGreaterThan(resultado.primero);
    expect(resultado.actualizadas).toBe(1);
  });

  it('la migración retira los privilegios por omisión al crear la tabla, sin esperar a db:roles', async function () {
    const concedidos = await conTransaccionRevertida(async function (cliente) {
      await cliente.query('DROP TABLE rechazos_accion_soporte');
      await cliente.query('DROP TABLE rechazos_reenvio_aviso');
      await cliente.query('DROP TABLE reenvios_aviso_vinculo');
      await cliente.query('DROP TABLE intentos_aviso_vinculo');
      await cliente.query('DROP TABLE cierres_aviso_vinculo');
      await cliente.query('DROP TABLE avisos_correccion_vinculo');
      await cliente.query('DROP TABLE reanudaciones_cola_correo');
      await cliente.query('DROP TABLE aprobaciones_correccion_operador');
      await cliente.query('DROP TABLE correcciones_vinculo_operador');
      await cliente.query('DROP TABLE aprobaciones_reclamo_operador');
      await cliente.query('DROP TABLE revisiones_reclamo_operador');
      await cliente.query('DROP TABLE codigos_empresa');
      await cliente.query('DROP TABLE eventos_estado_empresa');
      await cliente.query('DROP TABLE avisos_suscripcion');
      await cliente.query('DROP TABLE saldos_suscripcion');
      await cliente.query('DROP TABLE terminaciones_suscripcion');
      await cliente.query('DROP TABLE pruebas_correo_cobros');
      await cliente.query('DROP TABLE cobros_suscripcion');
      await cliente.query('DROP TABLE suscripciones');
      await cliente.query('DROP TABLE invitaciones_dueno');
      await cliente.query('DROP TABLE cambios_subdominio_empresa');
      await cliente.query('DROP TABLE desafios_webauthn_operador');
      await cliente.query('DROP TABLE passkeys_operador');
      await cliente.query('DROP TABLE codigos_recuperacion_operador');
      await cliente.query('DROP TABLE factores_totp_operador');
      await cliente.query('DROP TABLE sesiones_operador');
      await cliente.query('DROP TABLE verificaciones_correo_operador');
      await cliente.query('DROP TABLE aprobaciones_recuperacion_operador');
      await cliente.query('DROP TABLE revisiones_recuperacion_operador');
      await cliente.query('DROP TABLE dominios_empresa CASCADE');
      await cliente.query('DROP TABLE operadores_plataforma');
      await cliente.query('DROP FUNCTION operadores_plataforma_id_inmutable()');
      await cliente.query(readFileSync(MIGRACION, 'utf8'));
      const { rows } = await cliente.query<{ objeto: string; rol: string }>(
        `SELECT c.relname AS "objeto", pg_get_userbyid(a.grantee) AS "rol"
         FROM pg_class c CROSS JOIN LATERAL aclexplode(c.relacl) a
         WHERE c.oid IN ('operadores_plataforma'::regclass, 'operadores_plataforma_id_seq'::regclass)
           AND a.grantee <> c.relowner
         ORDER BY 1, 2`,
      );
      const omision = await cliente.query<{ total: number }>(
        `SELECT count(*)::int AS "total" FROM pg_default_acl d
         WHERE d.defaclrole = (SELECT oid FROM pg_roles WHERE rolname = current_user)`,
      );
      return { filas: rows, privilegiosPorOmision: omision.rows[0].total };
    });

    expect(concedidos.privilegiosPorOmision).toBeGreaterThan(0);
    expect(concedidos.filas).toEqual([]);
  });
});
