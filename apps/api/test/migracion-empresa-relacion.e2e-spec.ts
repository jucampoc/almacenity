import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { AppModule } from './../src/app.module';
import type { PrismaClient } from './../src/generated/prisma/client';
import type { PoolClient } from 'pg';
import { revertirContraccionRoles } from './aislamiento/estado-anterior-roles';
import { enTransaccionSqlRevertida, insertar } from './aislamiento/sql-revertido';
import { clientePropietario } from './propietario';

const TABLAS_RELACION = ['usuarios', 'usuario_permisos_historial', 'suscripciones_push'];
const TABLAS_FASE_2B = [
  'usuarios',
  'usuario_permisos',
  'usuario_permisos_historial',
  'suscripciones_push',
];
const UNICOS_GLOBALES = ['suscripciones_push_endpoint_key'];
const LLAVES_DE_AUTOR = [{ tabla: 'usuario_permisos_historial', columna: 'realizado_por' }];

const MIGRACION_SIN_OMISION = '20261212120000_empresa_relacion_sin_omision';

function sqlMigracion(nombre = '20261130120000_empresa_relacion'): string {
  return readFileSync(
    join(__dirname, '..', 'prisma', 'migrations', nombre, 'migration.sql'),
    'utf8',
  );
}

function sentencias(sql: string): string[] {
  return sql
    .split(';')
    .map(function (sentencia) {
      return sentencia
        .split('\n')
        .filter(function (linea) {
          return !linea.trim().startsWith('--');
        })
        .join('\n')
        .trim();
    })
    .filter(function (sentencia) {
      return sentencia.length > 0;
    });
}

function compararTabla(a: { tabla: string }, b: { tabla: string }): number {
  if (a.tabla === b.tabla) {
    return 0;
  }
  return a.tabla < b.tabla ? -1 : 1;
}

interface Huella {
  filas: number;
  huella: string;
}

describe('Migración de empresa_id en tablas de relación (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;

  async function huellas(cliente: PoolClient): Promise<Record<string, Huella>> {
    const resultado: Record<string, Huella> = {};
    for (const tabla of TABLAS_FASE_2B) {
      const { rows } = await cliente.query<Huella>(
        `SELECT count(*)::int AS "filas",
                md5(coalesce(string_agg((to_jsonb(t) - 'empresa_id')::text, '|' ORDER BY t."id"), '')) AS "huella"
         FROM "${tabla}" t`,
      );
      resultado[tabla] = rows[0];
    }
    return resultado;
  }

  async function filasFueraDeLaEmpresaInicial(cliente: PoolClient): Promise<number[]> {
    const resultado: number[] = [];
    for (const tabla of TABLAS_FASE_2B) {
      const { rows } = await cliente.query<{ n: number }>(
        `SELECT count(*)::int AS "n" FROM "${tabla}" WHERE "empresa_id" IS DISTINCT FROM 1`,
      );
      resultado.push(rows[0].n);
    }
    return resultado;
  }

  async function idDe(cliente: PoolClient, telefono: string): Promise<number> {
    const { rows } = await cliente.query<{ id: number }>(
      'SELECT "id" FROM "usuarios" WHERE "telefono" = $1',
      [telefono],
    );
    return rows[0].id;
  }

  async function sembrarTablasSinDatos(cliente: PoolClient) {
    const encargada = await idDe(cliente, '3000000001');
    const empacador = await idDe(cliente, '3000000002');
    await insertar(cliente, 'usuario_permisos', {
      usuario_id: empacador,
      permiso: 'costos.ver',
      tipo: 'concedido',
      asignado_por: encargada,
    });
    await insertar(cliente, 'usuario_permisos_historial', {
      empresa_id: 1,
      usuario_id: empacador,
      permiso: 'costos.ver',
      accion: 'conceder',
      realizado_por: encargada,
    });
    await insertar(cliente, 'suscripciones_push', {
      empresa_id: 1,
      usuario_id: empacador,
      endpoint: `https://push.ejemplo.test/${randomUUID()}`,
      p256dh: 'clave-publica-de-prueba',
      auth: 'secreto-de-prueba',
    });
  }

  beforeAll(async function () {
    const modulo: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    await app.init();
    prisma = clientePropietario();
  });

  afterAll(async function () {
    await app.close();
  });

  it('la migración solo agrega columnas, índices y llaves foráneas, sin UPDATE, DELETE ni DROP', function () {
    const sql = sqlMigracion().replaceAll('ON DELETE RESTRICT ON UPDATE RESTRICT', '');
    const instrucciones = sentencias(sql);

    expect(sql).not.toMatch(/\b(UPDATE|DELETE|DROP|TRUNCATE|INSERT)\b/i);
    expect(instrucciones).toHaveLength(TABLAS_FASE_2B.length * 3);
    for (const tabla of TABLAS_FASE_2B) {
      expect(instrucciones).toEqual(
        expect.arrayContaining([
          `ALTER TABLE "${tabla}" ADD COLUMN     "empresa_id" INTEGER NOT NULL DEFAULT 1`,
          `CREATE INDEX "${tabla}_empresa_id_idx" ON "${tabla}"("empresa_id")`,
          `ALTER TABLE "${tabla}" ADD CONSTRAINT "${tabla}_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id")`,
        ]),
      );
    }
  });

  it('la fase 14 solo retira el valor por defecto de empresa_id en las 3 tablas de relación', function () {
    expect(sentencias(sqlMigracion(MIGRACION_SIN_OMISION))).toEqual(
      ['usuarios', 'suscripciones_push', 'usuario_permisos_historial'].map(function (tabla) {
        return `ALTER TABLE "${tabla}" ALTER COLUMN "empresa_id" DROP DEFAULT`;
      }),
    );
  });

  it('las 3 tablas de relación tienen empresa_id obligatorio sin valor por defecto, con índice y llave hacia empresas', async function () {
    const columnas = await prisma.$queryRawUnsafe<
      { tabla: string; nula: string; omision: string | null; tipo: string }[]
    >(
      `SELECT "table_name" AS "tabla", "is_nullable" AS "nula", "column_default" AS "omision", "data_type" AS "tipo"
       FROM information_schema.columns
       WHERE "table_schema" = 'public' AND "column_name" = 'empresa_id' AND "table_name" = ANY ($1::text[])`,
      TABLAS_RELACION,
    );
    const llaves = await prisma.$queryRawUnsafe<
      { tabla: string; borrado: string; actualizacion: string }[]
    >(
      `SELECT c.conrelid::regclass::text AS "tabla", c.confdeltype::text AS "borrado", c.confupdtype::text AS "actualizacion"
       FROM pg_constraint c
       JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
       WHERE c.contype = 'f' AND c.confrelid = 'empresas'::regclass AND a.attname = 'empresa_id'
         AND array_length(c.conkey, 1) = 1 AND c.conrelid::regclass::text = ANY ($1::text[])`,
      TABLAS_RELACION,
    );
    const indices = await prisma.$queryRawUnsafe<{ indice: string }[]>(
      `SELECT "indexname" AS "indice" FROM pg_indexes
       WHERE "schemaname" = 'public' AND "indexname" = ANY ($1::text[])`,
      TABLAS_RELACION.map(function (tabla) {
        return `${tabla}_empresa_id_idx`;
      }),
    );

    const ordenadas = [...TABLAS_RELACION].sort();
    expect([...columnas].sort(compararTabla)).toEqual(
      ordenadas.map(function (tabla) {
        return { tabla, nula: 'NO', omision: null, tipo: 'integer' };
      }),
    );
    expect([...llaves].sort(compararTabla)).toEqual(
      ordenadas.map(function (tabla) {
        return { tabla, borrado: 'r', actualizacion: 'r' };
      }),
    );
    expect(indices).toHaveLength(TABLAS_RELACION.length);
  });

  it('conserva global el endpoint (teléfono y correo pasan a ser por empresa en la fase 6b), y simples las llaves de autor de permisos', async function () {
    const unicos = await prisma.$queryRawUnsafe<{ indice: string; definicion: string }[]>(
      `SELECT "indexname" AS "indice", "indexdef" AS "definicion" FROM pg_indexes
       WHERE "schemaname" = 'public' AND "indexname" = ANY ($1::text[])`,
      UNICOS_GLOBALES,
    );
    expect(unicos).toHaveLength(UNICOS_GLOBALES.length);
    for (const unico of unicos) {
      expect(unico.definicion).toMatch(/^CREATE UNIQUE INDEX/);
      expect(unico.definicion).not.toContain('empresa_id');
    }

    for (const { tabla, columna } of LLAVES_DE_AUTOR) {
      const llaves = await prisma.$queryRawUnsafe<{ columnas: string[]; destino: string }[]>(
        `SELECT array_agg(a.attname::text ORDER BY a.attname) AS "columnas", c.confrelid::regclass::text AS "destino"
         FROM pg_constraint c
         JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
         WHERE c.contype = 'f' AND c.conrelid = $1::regclass
           AND EXISTS (
             SELECT 1 FROM pg_attribute b
             WHERE b.attrelid = c.conrelid AND b.attnum = ANY (c.conkey) AND b.attname = $2
           )
         GROUP BY c.oid, c.confrelid`,
        tabla,
        columna,
      );
      expect(llaves).toEqual([{ columnas: [columna], destino: 'usuarios' }]);
    }
  });

  it('al aplicarse sobre filas existentes las asocia a la empresa inicial sin cambiar sus datos', async function () {
    await enTransaccionSqlRevertida(async function (cliente) {
      await revertirContraccionRoles(cliente);
      await sembrarTablasSinDatos(cliente);
      for (const tabla of TABLAS_FASE_2B) {
        await cliente.query(`ALTER TABLE "${tabla}" DROP COLUMN "empresa_id" CASCADE`);
      }
      const antes = await huellas(cliente);
      for (const tabla of TABLAS_FASE_2B) {
        expect(antes[tabla].filas).toBeGreaterThan(0);
      }

      await cliente.query(sqlMigracion());

      expect(await huellas(cliente)).toEqual(antes);
      expect(await filasFueraDeLaEmpresaInicial(cliente)).toEqual(
        TABLAS_FASE_2B.map(function () {
          return 0;
        }),
      );
    });
  });
});
