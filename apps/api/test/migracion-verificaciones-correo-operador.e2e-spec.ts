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
  '20261224120000_verificaciones_correo_operador',
  'migration.sql',
);
const REVOCACION_DEFINITIVA = {
  codigo: '23514',
  restriccion: 'verificaciones_correo_operador_revocacion_definitiva',
};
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
     VALUES ('Operador de tokens', $1, $2, now()) RETURNING id`,
    [correo, HASH_CONTRASENA],
  );
  return rows[0].id;
}

const INSERTAR_TOKEN = `INSERT INTO verificaciones_correo_operador (operador_id, token_hash, vence_en)
  VALUES ($1, $2, now() + interval '24 hours') RETURNING id`;

describe('Migración de tokens de verificación de operadores (e2e)', function () {
  it('crea la tabla global con las columnas de 15b-4a, sin empresa_id', async function () {
    const columnas = await conTransaccionRevertida(async function (cliente) {
      const { rows } = await cliente.query<Columna>(
        `SELECT column_name AS "columna", data_type AS "tipo", is_nullable = 'YES' AS "nula",
                column_default AS "omision"
         FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'verificaciones_correo_operador'
         ORDER BY ordinal_position`,
      );
      return rows;
    });

    expect(columnas).toEqual([
      {
        columna: 'id',
        tipo: 'integer',
        nula: false,
        omision: "nextval('verificaciones_correo_operador_id_seq'::regclass)",
      },
      { columna: 'operador_id', tipo: 'integer', nula: false, omision: null },
      { columna: 'token_hash', tipo: 'text', nula: false, omision: null },
      { columna: 'vence_en', tipo: 'timestamp with time zone', nula: false, omision: null },
      { columna: 'usado_en', tipo: 'timestamp with time zone', nula: true, omision: null },
      { columna: 'revocado_en', tipo: 'timestamp with time zone', nula: true, omision: null },
      {
        columna: 'creado_en',
        tipo: 'timestamp with time zone',
        nula: false,
        omision: 'CURRENT_TIMESTAMP',
      },
      {
        columna: 'actualizado_en',
        tipo: 'timestamp with time zone',
        nula: false,
        omision: 'CURRENT_TIMESTAMP',
      },
    ]);
  });

  it('tiene los triggers de revocación definitiva y de fecha de actualización', async function () {
    const triggers = await conTransaccionRevertida(async function (cliente) {
      const { rows } = await cliente.query<{ nombre: string; definicion: string }>(
        `SELECT tgname AS "nombre", pg_get_triggerdef(oid) AS "definicion"
         FROM pg_trigger
         WHERE tgrelid = 'verificaciones_correo_operador'::regclass AND NOT tgisinternal
         ORDER BY tgname`,
      );
      return rows;
    });

    expect(triggers).toEqual([
      {
        nombre: 'verificaciones_correo_operador_actualizado_en',
        definicion:
          'CREATE TRIGGER verificaciones_correo_operador_actualizado_en BEFORE UPDATE ON public.verificaciones_correo_operador FOR EACH ROW EXECUTE FUNCTION verificaciones_correo_operador_actualizado_en()',
      },
      {
        nombre: 'verificaciones_correo_operador_revocacion_definitiva',
        definicion:
          'CREATE TRIGGER verificaciones_correo_operador_revocacion_definitiva BEFORE UPDATE OF revocado_en ON public.verificaciones_correo_operador FOR EACH ROW EXECUTE FUNCTION verificaciones_correo_operador_revocacion_definitiva()',
      },
    ]);
  });

  it('una revocación no se deshace ni se cambia, aunque no exista otro token pendiente', async function () {
    const resultado = await conTransaccionRevertida(async function (cliente) {
      const operador = await crearOperador(cliente, 'definitiva.tokens@prueba.co');
      const id = (await cliente.query<{ id: number }>(INSERTAR_TOKEN, [operador, HASH_A])).rows[0]
        .id;
      await cliente.query(
        "UPDATE verificaciones_correo_operador SET revocado_en = now() - interval '1 minute' WHERE id = $1",
        [id],
      );
      const reabrir = await errorDe(
        cliente,
        'UPDATE verificaciones_correo_operador SET revocado_en = NULL WHERE id = $1',
        [id],
      );
      const cambiarFecha = await errorDe(
        cliente,
        'UPDATE verificaciones_correo_operador SET revocado_en = now() WHERE id = $1',
        [id],
      );
      const mismaFecha = await cliente.query(
        'UPDATE verificaciones_correo_operador SET revocado_en = revocado_en WHERE id = $1',
        [id],
      );
      const { rows } = await cliente.query<{ revocado: boolean }>(
        `SELECT revocado_en = (now() - interval '1 minute')::timestamptz(3) AS "revocado"
         FROM verificaciones_correo_operador WHERE id = $1`,
        [id],
      );
      return { reabrir, cambiarFecha, mismaFecha: mismaFecha.rowCount, fila: rows[0] };
    });

    expect(resultado).toEqual({
      reabrir: REVOCACION_DEFINITIVA,
      cambiarFecha: REVOCACION_DEFINITIVA,
      mismaFecha: 1,
      fila: { revocado: true },
    });
  });

  it('actualizado_en toma la fecha de creación y cada actualización lo renueva', async function () {
    const resultado = await conTransaccionRevertida(async function (cliente) {
      const operador = await crearOperador(cliente, 'actualizado.tokens@prueba.co');
      const otro = await crearOperador(cliente, 'otro.actualizado.tokens@prueba.co');
      const nuevo = await cliente.query<{ igualCreacion: boolean }>(
        `INSERT INTO verificaciones_correo_operador (operador_id, token_hash, vence_en)
         VALUES ($1, $2, now() + interval '24 hours')
         RETURNING actualizado_en = creado_en AS "igualCreacion"`,
        [otro, HASH_B],
      );
      const antiguo = await cliente.query<{ id: number }>(
        `INSERT INTO verificaciones_correo_operador (operador_id, token_hash, vence_en, creado_en, actualizado_en)
         VALUES ($1, $2, now() + interval '23 hours', now() - interval '1 hour', now() - interval '1 hour')
         RETURNING id`,
        [operador, HASH_A],
      );
      const revocado = await cliente.query<{ renovado: boolean; creacionIntacta: boolean }>(
        `UPDATE verificaciones_correo_operador SET revocado_en = now() WHERE id = $1
         RETURNING actualizado_en = now()::timestamptz(3) AS "renovado",
                   creado_en = (now() - interval '1 hour')::timestamptz(3) AS "creacionIntacta"`,
        [antiguo.rows[0].id],
      );
      return { alCrear: nuevo.rows[0].igualCreacion, alRevocar: revocado.rows[0] };
    });

    expect(resultado).toEqual({
      alCrear: true,
      alRevocar: { renovado: true, creacionIntacta: true },
    });
  });

  it('tiene llave primaria, llave foránea restrictiva, restricciones e índices, incluido el parcial', async function () {
    const resultado = await conTransaccionRevertida(async function (cliente) {
      const restricciones = await cliente.query<{ nombre: string; definicion: string }>(
        `SELECT conname AS "nombre", pg_get_constraintdef(oid) AS "definicion"
         FROM pg_constraint WHERE conrelid = 'verificaciones_correo_operador'::regclass
         ORDER BY conname`,
      );
      const indices = await cliente.query<{ nombre: string; definicion: string }>(
        `SELECT indexname AS "nombre", indexdef AS "definicion"
         FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'verificaciones_correo_operador'
         ORDER BY indexname`,
      );
      return { restricciones: restricciones.rows, indices: indices.rows };
    });

    expect(resultado.restricciones).toEqual([
      {
        nombre: 'verificaciones_correo_operador_operador_id_fkey',
        definicion:
          'FOREIGN KEY (operador_id) REFERENCES operadores_plataforma(id) ON UPDATE RESTRICT ON DELETE RESTRICT',
      },
      { nombre: 'verificaciones_correo_operador_pkey', definicion: 'PRIMARY KEY (id)' },
      {
        nombre: 'verificaciones_correo_operador_token_hash_check',
        definicion: "CHECK ((token_hash ~ '^[0-9a-f]{64}$'::text))",
      },
      {
        nombre: 'verificaciones_correo_operador_vence_en_check',
        definicion: 'CHECK ((vence_en > creado_en))',
      },
    ]);
    expect(resultado.indices).toEqual([
      {
        nombre: 'verificaciones_correo_operador_operador_id_idx',
        definicion:
          'CREATE INDEX verificaciones_correo_operador_operador_id_idx ON public.verificaciones_correo_operador USING btree (operador_id)',
      },
      {
        nombre: 'verificaciones_correo_operador_pkey',
        definicion:
          'CREATE UNIQUE INDEX verificaciones_correo_operador_pkey ON public.verificaciones_correo_operador USING btree (id)',
      },
      {
        nombre: 'verificaciones_correo_operador_token_hash_key',
        definicion:
          'CREATE UNIQUE INDEX verificaciones_correo_operador_token_hash_key ON public.verificaciones_correo_operador USING btree (token_hash)',
      },
      {
        nombre: 'verificaciones_correo_operador_vigente_key',
        definicion:
          'CREATE UNIQUE INDEX verificaciones_correo_operador_vigente_key ON public.verificaciones_correo_operador USING btree (operador_id) WHERE ((usado_en IS NULL) AND (revocado_en IS NULL))',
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
         WHERE c.oid IN ('verificaciones_correo_operador'::regclass,
                         'verificaciones_correo_operador_id_seq'::regclass)
         ORDER BY c.relname`,
      );
      const actual = await cliente.query<{ rol: string }>('SELECT current_user::text AS "rol"');
      return { objetos: rows, migraciones: actual.rows[0].rol };
    });

    expect(resultado.objetos).toEqual(
      ['verificaciones_correo_operador', 'verificaciones_correo_operador_id_seq'].map(
        function (objeto) {
          return {
            objeto,
            rls: false,
            forzado: false,
            propietario: resultado.migraciones,
            politicas: 0,
          };
        },
      ),
    );
  });

  it('acepta un token válido y rechaza hashes fuera de formato, vencimientos inválidos y operadores inexistentes', async function () {
    const resultado = await conTransaccionRevertida(async function (cliente) {
      const operador = await crearOperador(cliente, 'formato.tokens@prueba.co');
      const creado = await cliente.query<{ usado: Date | null; revocado: Date | null }>(
        `INSERT INTO verificaciones_correo_operador (operador_id, token_hash, vence_en)
         VALUES ($1, $2, now() + interval '24 hours')
         RETURNING usado_en AS "usado", revocado_en AS "revocado"`,
        [operador, HASH_A],
      );
      await cliente.query(
        'UPDATE verificaciones_correo_operador SET revocado_en = now() WHERE operador_id = $1',
        [operador],
      );
      const errores = [];
      for (const [operadorId, hash, vence] of [
        [operador, 'A'.repeat(64), "now() + interval '24 hours'"],
        [operador, 'a'.repeat(63), "now() + interval '24 hours'"],
        [operador, 'a'.repeat(65), "now() + interval '24 hours'"],
        [operador, 'g'.repeat(64), "now() + interval '24 hours'"],
        [operador, `${'a'.repeat(63)}\n`, "now() + interval '24 hours'"],
        [operador, HASH_B, 'now()'],
        [operador, HASH_B, "now() - interval '1 second'"],
        [-1, HASH_B, "now() + interval '24 hours'"],
        [operador, HASH_A, "now() + interval '24 hours'"],
      ] as const) {
        errores.push(
          await errorDe(
            cliente,
            `INSERT INTO verificaciones_correo_operador (operador_id, token_hash, vence_en)
             VALUES ($1, $2, ${vence})`,
            [operadorId, hash],
          ),
        );
      }
      return { creado: creado.rows[0], errores };
    });

    expect(resultado.creado).toEqual({ usado: null, revocado: null });
    expect(resultado.errores).toEqual([
      { codigo: '23514', restriccion: 'verificaciones_correo_operador_token_hash_check' },
      { codigo: '23514', restriccion: 'verificaciones_correo_operador_token_hash_check' },
      { codigo: '23514', restriccion: 'verificaciones_correo_operador_token_hash_check' },
      { codigo: '23514', restriccion: 'verificaciones_correo_operador_token_hash_check' },
      { codigo: '23514', restriccion: 'verificaciones_correo_operador_token_hash_check' },
      { codigo: '23514', restriccion: 'verificaciones_correo_operador_vence_en_check' },
      { codigo: '23514', restriccion: 'verificaciones_correo_operador_vence_en_check' },
      { codigo: '23503', restriccion: 'verificaciones_correo_operador_operador_id_fkey' },
      { codigo: '23505', restriccion: 'verificaciones_correo_operador_token_hash_key' },
    ]);
  });

  it('permite como máximo un token vigente por operador; usado o revocado deja emitir otro y la revocación no se reabre', async function () {
    const resultado = await conTransaccionRevertida(async function (cliente) {
      const operador = await crearOperador(cliente, 'vigente.tokens@prueba.co');
      const otro = await crearOperador(cliente, 'otro.vigente.tokens@prueba.co');
      const primero = (await cliente.query<{ id: number }>(INSERTAR_TOKEN, [operador, HASH_A]))
        .rows[0].id;
      const segundoVigente = await errorDe(cliente, INSERTAR_TOKEN, [operador, HASH_B]);
      await cliente.query(INSERTAR_TOKEN, [otro, HASH_C]);
      await cliente.query(
        'UPDATE verificaciones_correo_operador SET revocado_en = now() WHERE id = $1',
        [primero],
      );
      const trasRevocar = (await cliente.query<{ id: number }>(INSERTAR_TOKEN, [operador, HASH_B]))
        .rows[0].id;
      await cliente.query(
        'UPDATE verificaciones_correo_operador SET usado_en = now() WHERE id = $1',
        [trasRevocar],
      );
      await cliente.query(INSERTAR_TOKEN, [operador, 'd'.repeat(64)]);
      const reabrir = await errorDe(
        cliente,
        'UPDATE verificaciones_correo_operador SET revocado_en = NULL WHERE id = $1',
        [primero],
      );
      const { rows } = await cliente.query<{ total: number; vigentes: number }>(
        `SELECT count(*)::int AS "total",
                count(*) FILTER (WHERE usado_en IS NULL AND revocado_en IS NULL)::int AS "vigentes"
         FROM verificaciones_correo_operador WHERE operador_id = $1`,
        [operador],
      );
      return { segundoVigente, reabrir, conteo: rows[0] };
    });

    expect(resultado.segundoVigente).toEqual({
      codigo: '23505',
      restriccion: 'verificaciones_correo_operador_vigente_key',
    });
    expect(resultado.reabrir).toEqual(REVOCACION_DEFINITIVA);
    expect(resultado.conteo).toEqual({ total: 3, vigentes: 1 });
  });

  it('un operador con tokens no se puede borrar ni cambiar de id', async function () {
    const resultado = await conTransaccionRevertida(async function (cliente) {
      const operador = await crearOperador(cliente, 'restrictivo.tokens@prueba.co');
      await cliente.query(INSERTAR_TOKEN, [operador, HASH_A]);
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
      restriccion: 'verificaciones_correo_operador_operador_id_fkey',
    });
    expect(resultado.cambiarId.codigo).toBe('23514');
  });

  it('la migración retira los privilegios por omisión al crear la tabla, sin esperar a db:roles', async function () {
    const concedidos = await conTransaccionRevertida(async function (cliente) {
      await cliente.query('DROP TABLE verificaciones_correo_operador');
      await cliente.query(readFileSync(MIGRACION, 'utf8'));
      const { rows } = await cliente.query<{ objeto: string; rol: string }>(
        `SELECT c.relname AS "objeto", pg_get_userbyid(a.grantee) AS "rol"
         FROM pg_class c CROSS JOIN LATERAL aclexplode(c.relacl) a
         WHERE c.oid IN ('verificaciones_correo_operador'::regclass,
                         'verificaciones_correo_operador_id_seq'::regclass)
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
