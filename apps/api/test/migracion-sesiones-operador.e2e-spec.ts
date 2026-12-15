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
  '20261227120000_sesiones_operador',
  'migration.sql',
);
const CIERRE_DEFINITIVO = { codigo: '23514', restriccion: 'sesiones_operador_cierre_definitivo' };
const INMUTABLES = { codigo: '23514', restriccion: 'sesiones_operador_columnas_inmutables' };
const HASH_CONTRASENA = '$argon2id$v=19$m=19456,t=2,p=1$c2FsLWRlLXBydWViYQ$aGFzaC1kZS1wcnVlYmE';
const HASH_A = 'a'.repeat(64);
const HASH_B = 'b'.repeat(64);
const HASH_C = 'c'.repeat(64);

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

async function crearOperador(cliente: PoolClient, correo: string): Promise<number> {
  const { rows } = await cliente.query<{ id: number }>(
    `INSERT INTO operadores_plataforma (nombre, correo, contrasena_hash, actualizado_en)
     VALUES ('Operador de sesiones', $1, $2, now()) RETURNING id`,
    [correo, HASH_CONTRASENA],
  );
  return rows[0].id;
}

async function crearSesion(cliente: PoolClient, operador: number, hash: string): Promise<number> {
  const { rows } = await cliente.query<{ id: number }>(
    `INSERT INTO sesiones_operador (operador_id, identificador_hash, version_credencial, vence_en)
     VALUES ($1, $2, 1, now() + interval '12 hours') RETURNING id`,
    [operador, hash],
  );
  return rows[0].id;
}

describe('Migración de sesiones de operadores (e2e)', function () {
  it('crea la tabla global con las columnas de 15b-5a, sin empresa_id ni metadatos del dispositivo', async function () {
    const resultado = await conTransaccionRevertida(async function (cliente) {
      const columnas = await cliente.query<Columna>(
        `SELECT column_name AS "columna",
                CASE WHEN data_type = 'USER-DEFINED' THEN udt_name::text ELSE data_type END AS "tipo",
                is_nullable = 'YES' AS "nula", column_default AS "omision"
         FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'sesiones_operador'
         ORDER BY ordinal_position`,
      );
      const motivos = await cliente.query<{ motivo: string }>(
        `SELECT e.enumlabel AS "motivo" FROM pg_enum e
         WHERE e.enumtypid = 'motivo_cierre_sesion_operador'::regtype
         ORDER BY e.enumsortorder`,
      );
      return { columnas: columnas.rows, motivos: motivos.rows };
    });

    const fecha = 'timestamp with time zone';
    expect(resultado.columnas).toEqual([
      {
        columna: 'id',
        tipo: 'integer',
        nula: false,
        omision: "nextval('sesiones_operador_id_seq'::regclass)",
      },
      { columna: 'operador_id', tipo: 'integer', nula: false, omision: null },
      { columna: 'identificador_hash', tipo: 'text', nula: false, omision: null },
      { columna: 'version_credencial', tipo: 'integer', nula: false, omision: null },
      { columna: 'creada_en', tipo: fecha, nula: false, omision: 'CURRENT_TIMESTAMP' },
      { columna: 'ultima_actividad_en', tipo: fecha, nula: false, omision: 'CURRENT_TIMESTAMP' },
      { columna: 'vence_en', tipo: fecha, nula: false, omision: null },
      { columna: 'cerrada_en', tipo: fecha, nula: true, omision: null },
      {
        columna: 'motivo_cierre',
        tipo: 'motivo_cierre_sesion_operador',
        nula: true,
        omision: null,
      },
      { columna: 'mfa_completado_en', tipo: fecha, nula: true, omision: null },
      { columna: 'actualizado_en', tipo: fecha, nula: false, omision: 'CURRENT_TIMESTAMP' },
      { columna: 'reautenticada_en', tipo: fecha, nula: true, omision: null },
    ]);
    expect(resultado.motivos).toEqual([
      { motivo: 'cierre' },
      { motivo: 'revocacion' },
      { motivo: 'rotacion' },
    ]);
  });

  it('tiene llave primaria, llave foránea restrictiva, restricciones e índice parcial de sesiones abiertas', async function () {
    const resultado = await conTransaccionRevertida(async function (cliente) {
      const restricciones = await cliente.query<{ nombre: string; definicion: string }>(
        `SELECT conname AS "nombre", pg_get_constraintdef(oid) AS "definicion"
         FROM pg_constraint WHERE conrelid = 'sesiones_operador'::regclass
         ORDER BY conname`,
      );
      const indices = await cliente.query<{ nombre: string; definicion: string }>(
        `SELECT indexname AS "nombre", indexdef AS "definicion"
         FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'sesiones_operador'
         ORDER BY indexname`,
      );
      return { restricciones: restricciones.rows, indices: indices.rows };
    });

    expect(resultado.restricciones).toEqual([
      {
        nombre: 'sesiones_operador_cierre_check',
        definicion: 'CHECK (((cerrada_en IS NULL) = (motivo_cierre IS NULL)))',
      },
      {
        nombre: 'sesiones_operador_identificador_hash_check',
        definicion: "CHECK ((identificador_hash ~ '^[0-9a-f]{64}$'::text))",
      },
      {
        nombre: 'sesiones_operador_operador_id_fkey',
        definicion:
          'FOREIGN KEY (operador_id) REFERENCES operadores_plataforma(id) ON UPDATE RESTRICT ON DELETE RESTRICT',
      },
      { nombre: 'sesiones_operador_pkey', definicion: 'PRIMARY KEY (id)' },
      {
        nombre: 'sesiones_operador_reautenticada_en_check',
        definicion: 'CHECK (((reautenticada_en IS NULL) OR (mfa_completado_en IS NOT NULL)))',
      },
      {
        nombre: 'sesiones_operador_ultima_actividad_en_check',
        definicion:
          'CHECK (((ultima_actividad_en >= creada_en) AND (ultima_actividad_en <= vence_en)))',
      },
      {
        nombre: 'sesiones_operador_version_credencial_check',
        definicion: 'CHECK ((version_credencial >= 1))',
      },
    ]);
    expect(resultado.indices).toEqual([
      {
        nombre: 'sesiones_operador_abiertas_idx',
        definicion:
          'CREATE INDEX sesiones_operador_abiertas_idx ON public.sesiones_operador USING btree (operador_id) WHERE (cerrada_en IS NULL)',
      },
      {
        nombre: 'sesiones_operador_identificador_hash_key',
        definicion:
          'CREATE UNIQUE INDEX sesiones_operador_identificador_hash_key ON public.sesiones_operador USING btree (identificador_hash)',
      },
      {
        nombre: 'sesiones_operador_pkey',
        definicion:
          'CREATE UNIQUE INDEX sesiones_operador_pkey ON public.sesiones_operador USING btree (id)',
      },
    ]);
  });

  it('tiene los triggers de fecha de actualización, cierre definitivo y columnas inmutables', async function () {
    const triggers = await conTransaccionRevertida(async function (cliente) {
      const { rows } = await cliente.query<{ nombre: string; definicion: string }>(
        `SELECT tgname AS "nombre", pg_get_triggerdef(oid) AS "definicion"
         FROM pg_trigger
         WHERE tgrelid = 'sesiones_operador'::regclass AND NOT tgisinternal
         ORDER BY tgname`,
      );
      return rows;
    });

    expect(triggers).toEqual(
      [
        'sesiones_operador_actualizado_en',
        'sesiones_operador_cierre_definitivo',
        'sesiones_operador_columnas_inmutables',
      ].map(function (nombre) {
        return {
          nombre,
          definicion: `CREATE TRIGGER ${nombre} BEFORE UPDATE ON public.sesiones_operador FOR EACH ROW EXECUTE FUNCTION ${nombre}()`,
        };
      }),
    );
  });

  it('no tiene RLS y es propiedad del rol de migraciones, igual que su secuencia, su tipo y sus funciones', async function () {
    const resultado = await conTransaccionRevertida(async function (cliente) {
      const objetos = await cliente.query<{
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
         WHERE c.oid IN ('sesiones_operador'::regclass, 'sesiones_operador_id_seq'::regclass)
         ORDER BY c.relname`,
      );
      const otros = await cliente.query<{ objeto: string; propietario: string }>(
        `SELECT t.typname::text AS "objeto", pg_get_userbyid(t.typowner) AS "propietario"
         FROM pg_type t WHERE t.oid = 'motivo_cierre_sesion_operador'::regtype
         UNION ALL
         SELECT p.proname::text, pg_get_userbyid(p.proowner)
         FROM pg_proc p
         WHERE p.pronamespace = 'public'::regnamespace AND p.proname LIKE 'sesiones\\_operador\\_%'
         ORDER BY 1`,
      );
      const actual = await cliente.query<{ rol: string }>('SELECT current_user::text AS "rol"');
      return { objetos: objetos.rows, otros: otros.rows, migraciones: actual.rows[0].rol };
    });

    expect(resultado.objetos).toEqual(
      ['sesiones_operador', 'sesiones_operador_id_seq'].map(function (objeto) {
        return {
          objeto,
          rls: false,
          forzado: false,
          propietario: resultado.migraciones,
          politicas: 0,
        };
      }),
    );
    expect(resultado.otros).toEqual(
      [
        'motivo_cierre_sesion_operador',
        'sesiones_operador_actualizado_en',
        'sesiones_operador_cierre_definitivo',
        'sesiones_operador_columnas_inmutables',
      ].map(function (objeto) {
        return { objeto, propietario: resultado.migraciones };
      }),
    );
  });

  it('acepta una sesión válida y rechaza hashes, versiones, cierres y actividad fuera de las restricciones', async function () {
    const resultado = await conTransaccionRevertida(async function (cliente) {
      const operador = await crearOperador(cliente, 'formato.sesiones@prueba.co');
      const creada = await cliente.query<{
        abierta: boolean;
        actividad: boolean;
        mfa: Date | null;
      }>(
        `INSERT INTO sesiones_operador (operador_id, identificador_hash, version_credencial, vence_en)
         VALUES ($1, $2, 3, now() + interval '12 hours')
         RETURNING cerrada_en IS NULL AND motivo_cierre IS NULL AS "abierta",
                   ultima_actividad_en = creada_en AS "actividad", mfa_completado_en AS "mfa"`,
        [operador, HASH_A],
      );
      const errores = [];
      for (const [columnas, valores] of [
        ['', `'${'A'.repeat(64)}', 1, now() + interval '1 hour'`],
        ['', `'${'a'.repeat(63)}', 1, now() + interval '1 hour'`],
        ['', `'${'g'.repeat(64)}', 1, now() + interval '1 hour'`],
        ['', `'${'a'.repeat(63)}\n', 1, now() + interval '1 hour'`],
        ['', `'${HASH_B}', 0, now() + interval '1 hour'`],
        [', cerrada_en', `'${HASH_B}', 1, now() + interval '1 hour', now()`],
        [', motivo_cierre', `'${HASH_B}', 1, now() + interval '1 hour', 'cierre'`],
        ['', `'${HASH_B}', 1, now() - interval '1 second'`],
        [
          ', ultima_actividad_en',
          `'${HASH_B}', 1, now() + interval '1 hour', now() + interval '2 hours'`,
        ],
        [
          ', ultima_actividad_en',
          `'${HASH_B}', 1, now() + interval '1 hour', now() - interval '1 hour'`,
        ],
        ['', `'${HASH_A}', 1, now() + interval '1 hour'`],
      ] as const) {
        errores.push(
          await errorDe(
            cliente,
            `INSERT INTO sesiones_operador (operador_id, identificador_hash, version_credencial, vence_en${columnas})
             VALUES ($1, ${valores})`,
            [operador],
          ),
        );
      }
      errores.push(
        await errorDe(
          cliente,
          `INSERT INTO sesiones_operador (operador_id, identificador_hash, version_credencial, vence_en)
           VALUES (-1, $1, 1, now() + interval '1 hour')`,
          [HASH_B],
        ),
      );
      errores.push(
        await errorDe(
          cliente,
          `INSERT INTO sesiones_operador (operador_id, identificador_hash, version_credencial, vence_en, cerrada_en, motivo_cierre)
           VALUES ($1, $2, 1, now() + interval '1 hour', now(), 'expirada')`,
          [operador, HASH_B],
        ),
      );
      return { creada: creada.rows[0], errores };
    });

    const hash = { codigo: '23514', restriccion: 'sesiones_operador_identificador_hash_check' };
    const cierre = { codigo: '23514', restriccion: 'sesiones_operador_cierre_check' };
    const actividad = {
      codigo: '23514',
      restriccion: 'sesiones_operador_ultima_actividad_en_check',
    };
    expect(resultado.creada).toEqual({ abierta: true, actividad: true, mfa: null });
    expect(resultado.errores).toEqual([
      hash,
      hash,
      hash,
      hash,
      { codigo: '23514', restriccion: 'sesiones_operador_version_credencial_check' },
      cierre,
      cierre,
      actividad,
      actividad,
      actividad,
      { codigo: '23505', restriccion: 'sesiones_operador_identificador_hash_key' },
      { codigo: '23503', restriccion: 'sesiones_operador_operador_id_fkey' },
      {
        codigo: '22P02',
        restriccion: 'invalid input value for enum motivo_cierre_sesion_operador: "expirada"',
      },
    ]);
  });

  it('acepta los tres motivos de cierre y un cierre registrado no se deshace ni cambia', async function () {
    const resultado = await conTransaccionRevertida(async function (cliente) {
      const operador = await crearOperador(cliente, 'cierre.sesiones@prueba.co');
      const cerradas = [];
      for (const [motivo, hash] of [
        ['cierre', HASH_A],
        ['revocacion', HASH_B],
        ['rotacion', HASH_C],
      ] as const) {
        const id = await crearSesion(cliente, operador, hash);
        await cliente.query(
          `UPDATE sesiones_operador SET cerrada_en = now(), motivo_cierre = $2 WHERE id = $1`,
          [id, motivo],
        );
        cerradas.push(id);
      }
      const [id] = cerradas;
      const errores = [];
      for (const sentencia of [
        'UPDATE sesiones_operador SET cerrada_en = NULL, motivo_cierre = NULL WHERE id = $1',
        "UPDATE sesiones_operador SET cerrada_en = now() - interval '1 minute' WHERE id = $1",
        "UPDATE sesiones_operador SET motivo_cierre = 'revocacion' WHERE id = $1",
        'UPDATE sesiones_operador SET cerrada_en = NULL WHERE id = $1',
      ]) {
        errores.push(await errorDe(cliente, sentencia, [id]));
      }
      const mismaFecha = await cliente.query(
        'UPDATE sesiones_operador SET cerrada_en = cerrada_en, motivo_cierre = motivo_cierre WHERE id = $1',
        [id],
      );
      const { rows } = await cliente.query<{ motivo: string; cerrada: boolean }>(
        `SELECT motivo_cierre::text AS "motivo", cerrada_en IS NOT NULL AS "cerrada"
         FROM sesiones_operador WHERE id = ANY ($1::int[]) ORDER BY id`,
        [cerradas],
      );
      return { errores, mismaFecha: mismaFecha.rowCount, filas: rows };
    });

    expect(resultado.errores).toEqual([
      CIERRE_DEFINITIVO,
      CIERRE_DEFINITIVO,
      CIERRE_DEFINITIVO,
      CIERRE_DEFINITIVO,
    ]);
    expect(resultado.mismaFecha).toBe(1);
    expect(resultado.filas).toEqual([
      { motivo: 'cierre', cerrada: true },
      { motivo: 'revocacion', cerrada: true },
      { motivo: 'rotacion', cerrada: true },
    ]);
  });

  it('operador, identificador, versión, creación y vencimiento son inmutables; actividad y MFA sí cambian', async function () {
    const resultado = await conTransaccionRevertida(async function (cliente) {
      const operador = await crearOperador(cliente, 'inmutables.sesiones@prueba.co');
      const otro = await crearOperador(cliente, 'otro.inmutables.sesiones@prueba.co');
      const id = await crearSesion(cliente, operador, HASH_A);
      const errores = [];
      for (const [sentencia, valores] of [
        ['UPDATE sesiones_operador SET operador_id = $2 WHERE id = $1', [id, otro]],
        ['UPDATE sesiones_operador SET identificador_hash = $2 WHERE id = $1', [id, HASH_B]],
        ['UPDATE sesiones_operador SET version_credencial = 2 WHERE id = $1', [id]],
        [
          "UPDATE sesiones_operador SET creada_en = creada_en - interval '1 minute' WHERE id = $1",
          [id],
        ],
        [
          "UPDATE sesiones_operador SET vence_en = vence_en + interval '1 hour' WHERE id = $1",
          [id],
        ],
        [
          "UPDATE sesiones_operador SET vence_en = vence_en - interval '1 hour' WHERE id = $1",
          [id],
        ],
      ] as const) {
        errores.push(await errorDe(cliente, sentencia, [...valores]));
      }
      const permitidas = await cliente.query(
        `UPDATE sesiones_operador
         SET ultima_actividad_en = now() + interval '1 minute', mfa_completado_en = now(),
             operador_id = operador_id, identificador_hash = identificador_hash,
             version_credencial = version_credencial, creada_en = creada_en, vence_en = vence_en
         WHERE id = $1`,
        [id],
      );
      return { errores, permitidas: permitidas.rowCount };
    });

    expect(resultado.errores).toEqual([
      INMUTABLES,
      INMUTABLES,
      INMUTABLES,
      INMUTABLES,
      INMUTABLES,
      INMUTABLES,
    ]);
    expect(resultado.permitidas).toBe(1);
  });

  it('actualizado_en toma la fecha de creación y cada actualización lo renueva', async function () {
    const resultado = await conTransaccionRevertida(async function (cliente) {
      const operador = await crearOperador(cliente, 'actualizado.sesiones@prueba.co');
      const { rows } = await cliente.query<{ id: number; igual: boolean }>(
        `INSERT INTO sesiones_operador (operador_id, identificador_hash, version_credencial, vence_en)
         VALUES ($1, $2, 1, now() + interval '12 hours')
         RETURNING id, actualizado_en = now()::timestamptz(3) AS "igual"`,
        [operador, HASH_A],
      );
      const antiguo = await cliente.query<{ id: number }>(
        `INSERT INTO sesiones_operador
           (operador_id, identificador_hash, version_credencial, creada_en, ultima_actividad_en, vence_en, actualizado_en)
         VALUES ($1, $2, 1, now() - interval '2 hours', now() - interval '2 hours', now() + interval '1 hour',
                 now() - interval '2 hours')
         RETURNING id`,
        [operador, HASH_B],
      );
      await cliente.query(
        'UPDATE sesiones_operador SET ultima_actividad_en = now() WHERE id = $1',
        [antiguo.rows[0].id],
      );
      await cliente.query('UPDATE sesiones_operador SET actualizado_en = $2 WHERE id = $1', [
        rows[0].id,
        '2000-01-01T00:00:00Z',
      ]);
      const leidos = await cliente.query<{ renovado: boolean }>(
        `SELECT actualizado_en = now()::timestamptz(3) AS "renovado"
         FROM sesiones_operador WHERE id = ANY ($1::int[]) ORDER BY id`,
        [[rows[0].id, antiguo.rows[0].id]],
      );
      return { alCrear: rows[0].igual, renovados: leidos.rows };
    });

    expect(resultado.alCrear).toBe(true);
    expect(resultado.renovados).toEqual([{ renovado: true }, { renovado: true }]);
  });

  it('un operador con sesiones no se puede borrar ni cambiar de id', async function () {
    const resultado = await conTransaccionRevertida(async function (cliente) {
      const operador = await crearOperador(cliente, 'restrictivo.sesiones@prueba.co');
      await crearSesion(cliente, operador, HASH_A);
      const borrar = await errorDe(cliente, 'DELETE FROM operadores_plataforma WHERE id = $1', [
        operador,
      ]);
      const cambiarId = await errorDe(
        cliente,
        'UPDATE operadores_plataforma SET id = id + 1000 WHERE id = $1',
        [operador],
      );
      return { borrar, cambiarId };
    });

    expect(resultado.borrar).toEqual({
      codigo: '23503',
      restriccion: 'sesiones_operador_operador_id_fkey',
    });
    expect(resultado.cambiarId.codigo).toBe('23514');
  });

  it('la migración retira los privilegios por omisión al crear la tabla, sin esperar a db:roles', async function () {
    const concedidos = await conTransaccionRevertida(async function (cliente) {
      await cliente.query('DROP TABLE desafios_webauthn_operador');
      await cliente.query('DROP TABLE sesiones_operador');
      await cliente.query('DROP TYPE motivo_cierre_sesion_operador');
      await cliente.query('DROP FUNCTION sesiones_operador_actualizado_en()');
      await cliente.query('DROP FUNCTION sesiones_operador_cierre_definitivo()');
      await cliente.query('DROP FUNCTION sesiones_operador_columnas_inmutables()');
      await cliente.query(readFileSync(MIGRACION, 'utf8'));
      const { rows } = await cliente.query<{ objeto: string; rol: string }>(
        `SELECT c.relname AS "objeto", pg_get_userbyid(a.grantee) AS "rol"
         FROM pg_class c CROSS JOIN LATERAL aclexplode(c.relacl) a
         WHERE c.oid IN ('sesiones_operador'::regclass, 'sesiones_operador_id_seq'::regclass)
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
