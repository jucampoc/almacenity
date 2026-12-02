import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import pg, { type DatabaseError } from 'pg';
import type { PrismaClient } from './../src/generated/prisma/client';
import { clientePropietario, poolPropietario } from './propietario';

const MIGRACION_15G = join(
  __dirname,
  '../prisma/migrations/20270104120000_varias_empresas/migration.sql',
);
const REVERSION_15G = join(__dirname, '../prisma/reversiones/20270104120000_varias_empresas.sql');
const PRIVILEGIO_INSUFICIENTE = '42501';

class Revertir extends Error {}

function urlDe(variable: string): string {
  const url = process.env[variable];
  if (!url) {
    throw new Error(`Las pruebas e2e necesitan ${variable}. Ejecuta "npm run test:e2e".`);
  }
  return url;
}

async function enTransaccionRevertida<T>(operacion: (cliente: pg.PoolClient) => Promise<T>) {
  const cliente = await poolPropietario().connect();
  try {
    await cliente.query('BEGIN');
    return await operacion(cliente);
  } finally {
    await cliente.query('ROLLBACK');
    cliente.release();
  }
}

async function codigoDeError(promesa: Promise<unknown>): Promise<string | undefined> {
  try {
    await promesa;
    return undefined;
  } catch (error) {
    return (error as DatabaseError).code ?? (error as Error).message;
  }
}

async function conSavepoint<T>(cliente: pg.PoolClient, promesa: () => Promise<T>) {
  await cliente.query('SAVEPOINT intento');
  try {
    const resultado = await promesa();
    await cliente.query('RELEASE SAVEPOINT intento');
    return { error: undefined, resultado };
  } catch (error) {
    await cliente.query('ROLLBACK TO SAVEPOINT intento');
    return { error: error as DatabaseError, resultado: undefined };
  }
}

async function estadoRestriccion(cliente: pg.PoolClient) {
  const { rows } = await cliente.query<{
    columna: boolean;
    trigger: boolean;
    funcion: boolean;
    menciona: boolean;
  }>(
    `SELECT EXISTS (SELECT 1 FROM information_schema.columns
                    WHERE table_schema = 'public' AND table_name = 'empresas' AND column_name = 'ranura_unica') AS "columna",
            EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'empresas_ranura_unica') AS "trigger",
            EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'empresas_ranura_unica') AS "funcion",
            (SELECT prosrc LIKE '%una_sola_empresa%' FROM pg_proc
             WHERE oid = 'crear_empresa(text,text,text,text)'::regprocedure) AS "menciona"`,
  );
  return rows[0];
}

async function insertarEmpresa(cliente: pg.PoolClient, identificador: string) {
  return cliente.query(
    `INSERT INTO empresas (nombre, identificador, actualizado_en) VALUES ('Empresa', $1, now())`,
    [identificador],
  );
}

describe('Empresas y retiro de la restricción de una sola empresa (e2e)', function () {
  let prisma: PrismaClient;

  beforeAll(function () {
    prisma = clientePropietario();
  });

  it('crea una sola empresa inicial con nombre e identificador neutros', async function () {
    const empresas = await prisma.empresa.findMany({ where: { id: 1 } });

    expect(empresas).toEqual([
      expect.objectContaining({ id: 1, nombre: 'Empresa principal', identificador: 'principal' }),
    ]);
  });

  it('el estado final no tiene el trigger, la función ni la columna de la ranura única', async function () {
    await enTransaccionRevertida(async function (cliente) {
      expect(await estadoRestriccion(cliente)).toEqual({
        columna: false,
        trigger: false,
        funcion: false,
        menciona: false,
      });
      const { rows } = await cliente.query<{ definer: boolean; configuracion: string[] }>(
        `SELECT prosecdef AS definer, proconfig AS configuracion FROM pg_proc
         WHERE oid = 'crear_empresa(text,text,text,text)'::regprocedure`,
      );
      expect(rows).toEqual([{ definer: true, configuracion: ['search_path=pg_catalog, pg_temp'] }]);
    });
  });

  it('sin ningún parámetro de la base admite varias empresas, pero el identificador sigue siendo único', async function () {
    await enTransaccionRevertida(async function (cliente) {
      const { rows: parametro } = await cliente.query<{ total: number }>(
        `SELECT count(*)::int AS total FROM pg_db_role_setting s JOIN pg_database d ON d.oid = s.setdatabase
         WHERE d.datname = current_database() AND array_to_string(s.setconfig, ',') LIKE '%permitir_varias_empresas%'`,
      );
      expect(parametro[0].total).toBe(0);
      const { rows: antes } = await cliente.query<{ total: number }>(
        'SELECT count(*)::int AS total FROM empresas',
      );
      await insertarEmpresa(cliente, 'empresa-a');
      await insertarEmpresa(cliente, 'empresa-b');
      const repetida = await conSavepoint(cliente, function () {
        return insertarEmpresa(cliente, 'empresa-a');
      });
      expect(repetida.error?.code).toBe('23505');
      expect(repetida.error?.constraint).toBe('empresas_identificador_key');
      const { rows: despues } = await cliente.query<{ total: number }>(
        'SELECT count(*)::int AS total FROM empresas',
      );
      expect(despues[0].total).toBe(antes[0].total + 2);
    });
  });

  it('rechaza identificadores que no sirven como subdominio y nombres vacíos o con espacios sobrantes', async function () {
    await enTransaccionRevertida(async function (cliente) {
      for (const identificador of [
        'Mayusculas',
        'con espacio',
        '-inicio',
        'fin-',
        'tilde-ñ',
        '',
        'a'.repeat(64),
      ]) {
        const intento = await conSavepoint(cliente, function () {
          return insertarEmpresa(cliente, identificador);
        });
        expect(intento.error?.code).toBe('23514');
      }
      for (const nombre of ['', '   ', ' Empresa', 'a'.repeat(81)]) {
        const intento = await conSavepoint(cliente, function () {
          return cliente.query(
            `INSERT INTO empresas (nombre, identificador, actualizado_en) VALUES ($1, 'valida', now())`,
            [nombre],
          );
        });
        expect(intento.error?.code).toBe('23514');
      }
      await insertarEmpresa(cliente, 'a'.repeat(63));
    });
  });

  it('el rol de la API sigue sin poder crear empresas', async function () {
    const cliente = new pg.Client({ connectionString: urlDe('DATABASE_URL') });
    await cliente.connect();
    try {
      expect(
        await codigoDeError(
          cliente.query(
            "INSERT INTO empresas (nombre, identificador, actualizado_en) VALUES ('X', 'api-15g', now())",
          ),
        ),
      ).toBe(PRIVILEGIO_INSUFICIENTE);
      expect(
        await codigoDeError(
          cliente.query("SELECT * FROM crear_empresa('x', 'X', 'api-15g', 'api-15g')"),
        ),
      ).toBe(PRIVILEGIO_INSUFICIENTE);
    } finally {
      await cliente.end();
    }
  });

  it('la reversión se detiene sin cambios si hay más de una empresa', async function () {
    await enTransaccionRevertida(async function (cliente) {
      await insertarEmpresa(cliente, 'reversion-15g');
      const intento = await conSavepoint(cliente, function () {
        return cliente.query(readFileSync(REVERSION_15G, 'utf8'));
      });
      expect(intento.error?.code).toBe('23514');
      expect(intento.error?.message).toContain('una sola empresa');
      expect(await estadoRestriccion(cliente)).toEqual({
        columna: false,
        trigger: false,
        funcion: false,
        menciona: false,
      });
    });
  });

  it('con una sola empresa, la reversión restaura la restricción y la migración se puede volver a aplicar', async function () {
    await enTransaccionRevertida(async function (cliente) {
      const { rows } = await cliente.query<{ total: number }>(
        'SELECT count(*)::int AS total FROM empresas',
      );
      if (rows[0].total !== 1) {
        throw new Revertir(`Se esperaba una sola empresa y hay ${rows[0].total}.`);
      }
      await cliente.query(readFileSync(REVERSION_15G, 'utf8'));
      expect(await estadoRestriccion(cliente)).toEqual({
        columna: true,
        trigger: true,
        funcion: true,
        menciona: true,
      });
      const segunda = await conSavepoint(cliente, function () {
        return insertarEmpresa(cliente, 'segunda-15g');
      });
      expect(segunda.error?.code).toBe('23505');
      expect(segunda.error?.constraint).toBe('empresas_ranura_unica_key');

      await cliente.query(readFileSync(MIGRACION_15G, 'utf8'));
      expect(await estadoRestriccion(cliente)).toEqual({
        columna: false,
        trigger: false,
        funcion: false,
        menciona: false,
      });
      await insertarEmpresa(cliente, 'segunda-15g');
    });
  });
});
