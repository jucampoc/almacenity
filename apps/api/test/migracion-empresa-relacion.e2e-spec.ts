import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { AppModule } from './../src/app.module';
import type { Transaccion } from './../src/inventario/movimientos/movimientos.repository';
import type { PrismaClient } from './../src/generated/prisma/client';
import { clientePropietario } from './propietario';

const TABLAS_RELACION = [
  'usuarios',
  'usuario_permisos',
  'usuario_permisos_historial',
  'suscripciones_push',
];
const UNICOS_GLOBALES = [
  'usuarios_telefono_key',
  'usuarios_correo_key',
  'suscripciones_push_endpoint_key',
  'usuario_permisos_usuario_id_permiso_key',
];
const LLAVES_DE_AUTOR = [
  { tabla: 'usuario_permisos', columna: 'asignado_por' },
  { tabla: 'usuario_permisos_historial', columna: 'realizado_por' },
];

function sqlMigracion(): string {
  return readFileSync(
    join(
      __dirname,
      '..',
      'prisma',
      'migrations',
      '20261130120000_empresa_relacion',
      'migration.sql',
    ),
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

class Revertir extends Error {}

describe('Migración de empresa_id en tablas de relación (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;

  async function errorDe(operacion: Promise<unknown>): Promise<unknown> {
    try {
      await operacion;
    } catch (error) {
      return error;
    }
    throw new Error('La operación debía fallar');
  }

  async function enTransaccionRevertida(operacion: (tx: Transaccion) => Promise<void>) {
    const error = await errorDe(
      prisma.$transaction(
        async function (tx) {
          await operacion(tx);
          throw new Revertir();
        },
        { maxWait: 10000, timeout: 60000 },
      ),
    );
    if (!(error instanceof Revertir)) {
      throw error;
    }
  }

  async function huellas(tx: Transaccion): Promise<Record<string, Huella>> {
    const resultado: Record<string, Huella> = {};
    for (const tabla of TABLAS_RELACION) {
      const [fila] = await tx.$queryRawUnsafe<Huella[]>(
        `SELECT count(*)::int AS "filas",
                md5(coalesce(string_agg((to_jsonb(t) - 'empresa_id')::text, '|' ORDER BY t."id"), '')) AS "huella"
         FROM "${tabla}" t`,
      );
      resultado[tabla] = fila;
    }
    return resultado;
  }

  async function filasFueraDeLaEmpresaInicial(tx: Transaccion): Promise<number[]> {
    const resultado: number[] = [];
    for (const tabla of TABLAS_RELACION) {
      const [fila] = await tx.$queryRawUnsafe<{ n: number }[]>(
        `SELECT count(*)::int AS "n" FROM "${tabla}" WHERE "empresa_id" IS DISTINCT FROM 1`,
      );
      resultado.push(fila.n);
    }
    return resultado;
  }

  async function sembrarTablasSinDatos(tx: Transaccion) {
    const encargada = await tx.usuario.findUniqueOrThrow({ where: { telefono: '3000000001' } });
    const empacador = await tx.usuario.findUniqueOrThrow({ where: { telefono: '3000000002' } });

    await tx.usuarioPermiso.create({
      data: {
        usuarioId: empacador.id,
        permiso: 'costos.ver',
        tipo: 'concedido',
        asignadoPorId: encargada.id,
      },
    });
    await tx.usuarioPermisoHistorial.create({
      data: {
        usuarioId: empacador.id,
        permiso: 'costos.ver',
        accion: 'conceder',
        realizadoPorId: encargada.id,
      },
    });
    await tx.suscripcionPush.create({
      data: {
        usuarioId: empacador.id,
        endpoint: `https://push.ejemplo.test/${randomUUID()}`,
        p256dh: 'clave-publica-de-prueba',
        auth: 'secreto-de-prueba',
      },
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
    expect(instrucciones).toHaveLength(TABLAS_RELACION.length * 3);
    for (const tabla of TABLAS_RELACION) {
      expect(instrucciones).toEqual(
        expect.arrayContaining([
          `ALTER TABLE "${tabla}" ADD COLUMN     "empresa_id" INTEGER NOT NULL DEFAULT 1`,
          `CREATE INDEX "${tabla}_empresa_id_idx" ON "${tabla}"("empresa_id")`,
          `ALTER TABLE "${tabla}" ADD CONSTRAINT "${tabla}_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id")`,
        ]),
      );
    }
  });

  it('las 4 tablas de relación tienen empresa_id obligatorio con valor 1 por defecto, índice y llave hacia empresas', async function () {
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
        return { tabla, nula: 'NO', omision: '1', tipo: 'integer' };
      }),
    );
    expect([...llaves].sort(compararTabla)).toEqual(
      ordenadas.map(function (tabla) {
        return { tabla, borrado: 'r', actualizacion: 'r' };
      }),
    );
    expect(indices).toHaveLength(TABLAS_RELACION.length);
  });

  it('conserva globales el teléfono, el correo y el endpoint, y simples las llaves de autor de permisos', async function () {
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
    await enTransaccionRevertida(async function (tx) {
      await sembrarTablasSinDatos(tx);
      for (const tabla of TABLAS_RELACION) {
        await tx.$executeRawUnsafe(`ALTER TABLE "${tabla}" DROP COLUMN "empresa_id" CASCADE`);
      }
      const antes = await huellas(tx);
      for (const tabla of TABLAS_RELACION) {
        expect(antes[tabla].filas).toBeGreaterThan(0);
      }

      for (const sentencia of sentencias(sqlMigracion())) {
        await tx.$executeRawUnsafe(sentencia);
      }

      expect(await huellas(tx)).toEqual(antes);
      expect(await filasFueraDeLaEmpresaInicial(tx)).toEqual(
        TABLAS_RELACION.map(function () {
          return 0;
        }),
      );
    });
  });
});
