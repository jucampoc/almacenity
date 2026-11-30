import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import type { PoolClient } from 'pg';
import { AppModule } from './../src/app.module';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { crearCadena, enTransaccionSqlRevertida } from './aislamiento/sql-revertido';
import type { PrismaClient } from './../src/generated/prisma/client';
import { clientePropietario, usuarioDeEmpresaInicial } from './propietario';

const ESTADO_ANTERIOR = [
  'DROP INDEX "pedidos_empresa_id_numero_key"',
  'DROP INDEX "facturas_empresa_id_numero_key"',
  'CREATE UNIQUE INDEX "pedidos_numero_key" ON "pedidos"("numero")',
  'CREATE UNIQUE INDEX "facturas_numero_key" ON "facturas"("numero")',
  'CREATE SEQUENCE "pedidos_numero_seq" OWNED BY "pedidos"."numero"',
  `SELECT setval('pedidos_numero_seq', (SELECT coalesce(max("numero"), 0) + 1 FROM "pedidos"), false)`,
  `ALTER TABLE "pedidos" ALTER COLUMN "numero" SET DEFAULT nextval('pedidos_numero_seq')`,
];

function sqlMigracion(): string {
  return readFileSync(
    join(
      __dirname,
      '..',
      'prisma',
      'migrations',
      '20261204120000_numeros_por_empresa',
      'migration.sql',
    ),
    'utf8',
  );
}

async function huellas(cliente: PoolClient): Promise<Record<string, string>> {
  const resultado: Record<string, string> = {};
  for (const tabla of ['pedidos', 'facturas']) {
    const { rows } = await cliente.query<{ huella: string }>(
      `SELECT count(*)::int || ':' || md5(coalesce(string_agg(to_jsonb(t)::text, '|' ORDER BY t."id"), '')) AS "huella"
       FROM "${tabla}" t`,
    );
    resultado[tabla] = rows[0].huella;
  }
  return resultado;
}

describe('Migración de números de pedido y factura por empresa (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let usuarioA: number;

  beforeAll(async function () {
    const modulo: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    await app.init();
    prisma = clientePropietario();
    usuarioA = (
      await prisma.usuario.findUniqueOrThrow({ where: usuarioDeEmpresaInicial('3000000001') })
    ).id;
  });

  afterAll(async function () {
    await app.close();
  });

  it('solo cambia índices, el valor por defecto y la secuencia, sin renumerar ni tocar filas', function () {
    const sql = sqlMigracion();

    expect(sql).not.toMatch(/\b(UPDATE|DELETE|TRUNCATE|INSERT)\b/i);
    expect(sql).not.toMatch(/DROP TABLE|DROP COLUMN|setval|nextval/i);
    expect(sql).toContain(
      'CREATE UNIQUE INDEX "pedidos_empresa_id_numero_key" ON "pedidos"("empresa_id", "numero")',
    );
    expect(sql).toContain(
      'CREATE UNIQUE INDEX "facturas_empresa_id_numero_key" ON "facturas"("empresa_id", "numero")',
    );
  });

  it('al aplicarse sobre pedidos y facturas existentes conserva sus números y demás datos', async function () {
    await enTransaccionSqlRevertida(async function (cliente) {
      await crearCadena(cliente, EMPRESA_INICIAL_ID, usuarioA, 'Numeración histórica');
      for (const sentencia of ESTADO_ANTERIOR) {
        await cliente.query(sentencia);
      }
      const antes = await huellas(cliente);
      const { rows: muestra } = await cliente.query<{ id: number; numero: number }>(
        'SELECT "id", "numero" FROM "pedidos" ORDER BY "id"',
      );
      expect(muestra.length).toBeGreaterThan(0);

      await cliente.query(sqlMigracion());

      expect(await huellas(cliente)).toEqual(antes);
      const { rows: despues } = await cliente.query<{ id: number; numero: number }>(
        'SELECT "id", "numero" FROM "pedidos" ORDER BY "id"',
      );
      expect(despues).toEqual(muestra);
      const { rows: secuencias } = await cliente.query(
        `SELECT 1 FROM pg_class WHERE "relkind" = 'S' AND "relname" = 'pedidos_numero_seq'`,
      );
      expect(secuencias).toEqual([]);
    });
  });
});
