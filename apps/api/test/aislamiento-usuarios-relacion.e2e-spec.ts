import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import type { PoolClient } from 'pg';
import { AppModule } from './../src/app.module';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import {
  limpiarEmpresaB,
  sembrarEmpresaB,
  type SemillaEmpresaB,
} from './aislamiento/semilla-empresa-b';
import { revertirContraccionRoles } from './aislamiento/estado-anterior-roles';
import { enTransaccionSqlRevertida, insertar, intentar } from './aislamiento/sql-revertido';
import type { PrismaClient } from './../src/generated/prisma/client';
import { clientePropietario } from './propietario';

const CODIGO_LLAVE_FORANEA = '23503';
const CODIGO_CHEQUEO = '23514';
const TABLAS_RELACION = ['usuario_permisos_historial', 'suscripciones_push'];
const TABLAS_RELACION_FASE_6C = ['usuario_permisos', ...TABLAS_RELACION];

const LLAVE_AJUSTES_FASE_6C =
  'FOREIGN KEY (empresa_id, usuario_id) REFERENCES usuarios(empresa_id, id) ON UPDATE RESTRICT ON DELETE RESTRICT';

const LLAVES: Record<string, string> = {
  usuario_permisos_historial_usuario_id_fkey:
    'FOREIGN KEY (empresa_id, usuario_id) REFERENCES usuarios(empresa_id, id) ON UPDATE RESTRICT ON DELETE RESTRICT',
  suscripciones_push_usuario_id_fkey:
    'FOREIGN KEY (empresa_id, usuario_id) REFERENCES usuarios(empresa_id, id) ON UPDATE RESTRICT ON DELETE CASCADE',
};

const LLAVES_FASE_6C: Record<string, string> = {
  usuario_permisos_usuario_id_fkey: LLAVE_AJUSTES_FASE_6C,
  ...LLAVES,
};

const LLAVES_DE_AUTOR: Record<string, string> = {
  usuario_permisos_historial_realizado_por_fkey:
    'FOREIGN KEY (realizado_por) REFERENCES usuarios(id) ON UPDATE CASCADE ON DELETE RESTRICT',
};

const LLAVES_ANTERIORES = [
  'ALTER TABLE "usuario_permisos" ADD CONSTRAINT "usuario_permisos_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE',
  'ALTER TABLE "usuario_permisos_historial" ADD CONSTRAINT "usuario_permisos_historial_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE',
  'ALTER TABLE "suscripciones_push" ADD CONSTRAINT "suscripciones_push_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE',
];

type Fila = (
  empresaId: number,
  usuarioId: number,
  autorId: number,
  permiso?: string,
) => Record<string, unknown>;

const FILAS: Record<string, Fila> = {
  usuario_permisos: function (empresaId, usuarioId, autorId, permiso = 'reportes.ver') {
    return {
      empresa_id: empresaId,
      usuario_id: usuarioId,
      permiso,
      tipo: 'concedido',
      asignado_por: autorId,
    };
  },
  usuario_permisos_historial: function (empresaId, usuarioId, autorId, permiso = 'reportes.ver') {
    return {
      empresa_id: empresaId,
      usuario_id: usuarioId,
      permiso,
      accion: 'conceder',
      realizado_por: autorId,
    };
  },
  suscripciones_push: function (empresaId, usuarioId) {
    return {
      empresa_id: empresaId,
      usuario_id: usuarioId,
      endpoint: `https://push.prueba/${randomUUID()}`,
      p256dh: 'clave-publica',
      auth: 'secreto',
    };
  },
};

function sqlMigracion(): string {
  return readFileSync(
    join(
      __dirname,
      '..',
      'prisma',
      'migrations',
      '20261202120000_empresa_usuario_relacion',
      'migration.sql',
    ),
    'utf8',
  );
}

async function restaurarEstadoAnterior(cliente: PoolClient): Promise<void> {
  await cliente.query('DROP TRIGGER "usuarios_empresa_inmutable" ON "usuarios"');
  await cliente.query('DROP FUNCTION "usuarios_empresa_inmutable"()');
  for (const tabla of TABLAS_RELACION_FASE_6C) {
    await cliente.query(`ALTER TABLE "${tabla}" DROP CONSTRAINT "${tabla}_usuario_id_fkey"`);
    await cliente.query(`DROP INDEX "${tabla}_empresa_id_usuario_id_idx"`);
  }
  await cliente.query('DROP INDEX "usuarios_empresa_id_id_key" CASCADE');
  for (const llave of LLAVES_ANTERIORES) {
    await cliente.query(llave);
  }
}

async function huellas(cliente: PoolClient): Promise<Record<string, string>> {
  const resultado: Record<string, string> = {};
  for (const tabla of ['usuarios', ...TABLAS_RELACION_FASE_6C]) {
    const { rows } = await cliente.query<{ huella: string }>(
      `SELECT count(*)::int || ':' || md5(coalesce(string_agg(to_jsonb(t)::text, '|' ORDER BY t."id"), '')) AS "huella"
       FROM "${tabla}" t`,
    );
    resultado[tabla] = rows[0].huella;
  }
  return resultado;
}

async function empacadorDe(cliente: PoolClient, empresaId: number): Promise<number> {
  const { rows } = await cliente.query<{ id: number }>(
    `SELECT "id" FROM "roles" WHERE "empresa_id" = $1 AND "predeterminado" AND "rol_origen" = 'empacador'`,
    [empresaId],
  );
  return rows[0].id;
}

describe('Filas del historial de permisos y suscripciones push con usuario de la misma empresa (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let semilla: SemillaEmpresaB;
  let usuarioA: number;

  beforeAll(async function () {
    const modulo: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    await app.init();
    prisma = clientePropietario();
    semilla = await sembrarEmpresaB(prisma);
    usuarioA = (
      await prisma.usuario.findFirstOrThrow({
        where: { empresaId: EMPRESA_INICIAL_ID, rolAsignado: { rolOrigen: 'encargada' } },
        orderBy: { id: 'asc' },
      })
    ).id;
  });

  afterAll(async function () {
    await limpiarEmpresaB(prisma);
    await app.close();
  });

  it('las dos llaves son compuestas hacia usuarios(empresa_id, id), con índice, y la de autor sigue simple', async function () {
    await enTransaccionSqlRevertida(async function (cliente) {
      const { rows: llaves } = await cliente.query<{ nombre: string; definicion: string }>(
        `SELECT "conname" AS "nombre", pg_get_constraintdef("oid") AS "definicion" FROM pg_constraint
         WHERE "conname" = ANY ($1::text[])`,
        [[...Object.keys(LLAVES), ...Object.keys(LLAVES_DE_AUTOR)]],
      );
      const { rows: indices } = await cliente.query<{ indice: string; definicion: string }>(
        `SELECT "indexname" AS "indice", "indexdef" AS "definicion" FROM pg_indexes
         WHERE "schemaname" = 'public' AND "indexname" = ANY ($1::text[])`,
        [
          [
            'usuarios_empresa_id_id_key',
            ...TABLAS_RELACION.map(function (tabla) {
              return `${tabla}_empresa_id_usuario_id_idx`;
            }),
          ],
        ],
      );
      const definiciones: Record<string, string> = {};
      for (const fila of [...llaves, ...indices]) {
        definiciones['nombre' in fila ? fila.nombre : fila.indice] = fila.definicion;
      }

      expect(definiciones).toEqual({
        ...LLAVES,
        ...LLAVES_DE_AUTOR,
        usuarios_empresa_id_id_key:
          'CREATE UNIQUE INDEX usuarios_empresa_id_id_key ON public.usuarios USING btree (empresa_id, id)',
        ...Object.fromEntries(
          TABLAS_RELACION.map(function (tabla) {
            return [
              `${tabla}_empresa_id_usuario_id_idx`,
              `CREATE INDEX ${tabla}_empresa_id_usuario_id_idx ON public.${tabla} USING btree (empresa_id, usuario_id)`,
            ];
          }),
        ),
      });
    });
  });

  it.each(TABLAS_RELACION)(
    '%s acepta un usuario de la misma empresa y rechaza un usuario de otra',
    async function (tabla) {
      await enTransaccionSqlRevertida(async function (cliente) {
        const fila = FILAS[tabla];
        const empresaB = semilla.empresaId;
        const usuarioB = semilla.usuarios.encargada.id;
        const autorB = semilla.usuarios.dueno.id;

        const deB = await intentar(cliente, function () {
          return insertar(cliente, tabla, fila(empresaB, usuarioB, autorB));
        });
        const deA = await intentar(cliente, function () {
          return insertar(cliente, tabla, fila(EMPRESA_INICIAL_ID, usuarioA, usuarioA));
        });
        const bHaciaA = await intentar(cliente, function () {
          return insertar(cliente, tabla, fila(empresaB, usuarioA, autorB, 'pedidos.ver'));
        });
        const aHaciaB = await intentar(cliente, function () {
          return insertar(
            cliente,
            tabla,
            fila(EMPRESA_INICIAL_ID, usuarioB, usuarioA, 'pedidos.ver'),
          );
        });

        expect(deB).toBeNull();
        expect(deA).toBeNull();
        for (const error of [bHaciaA, aHaciaB]) {
          expect(error?.code).toBe(CODIGO_LLAVE_FORANEA);
          expect(error?.constraint).toBe(`${tabla}_usuario_id_fkey`);
        }
      });
    },
  );

  it('cambiar usuarios.empresa_id se rechaza, con o sin filas dependientes, y el resto del usuario sí se puede actualizar', async function () {
    await enTransaccionSqlRevertida(async function (cliente) {
      const sinDependientes = await insertar(cliente, 'usuarios', {
        empresa_id: semilla.empresaId,
        nombre: 'Usuario B sin filas',
        telefono: '3990098900',
        contrasena_hash: 'x',
        clase: 'empleado',
        rol_id: await empacadorDe(cliente, semilla.empresaId),
      });

      const errores = [];
      for (const [id, empresaId] of [
        [sinDependientes.id, EMPRESA_INICIAL_ID],
        [semilla.usuarios.empacador.id, EMPRESA_INICIAL_ID],
        [usuarioA, semilla.empresaId],
      ]) {
        errores.push(
          await intentar(cliente, function () {
            return cliente.query('UPDATE "usuarios" SET "empresa_id" = $1 WHERE "id" = $2', [
              empresaId,
              id,
            ]);
          }),
        );
      }
      const otrosCampos = await intentar(cliente, function () {
        return cliente.query(
          'UPDATE "usuarios" SET "nombre" = $1, "empresa_id" = "empresa_id" WHERE "id" = $2',
          ['Usuario B renombrado', sinDependientes.id],
        );
      });

      for (const error of errores) {
        expect(error?.code).toBe(CODIGO_CHEQUEO);
        expect(error?.message).toBe('usuarios_empresa_inmutable');
      }
      expect(otrosCampos).toBeNull();
      const { rows } = await cliente.query<{ id: number; empresaId: number }>(
        'SELECT "id", "empresa_id" AS "empresaId" FROM "usuarios" WHERE "id" = ANY ($1::int[]) ORDER BY "id"',
        [[sinDependientes.id, semilla.usuarios.empacador.id, usuarioA]],
      );
      expect(rows).toEqual(
        expect.arrayContaining([
          { id: sinDependientes.id, empresaId: semilla.empresaId },
          { id: semilla.usuarios.empacador.id, empresaId: semilla.empresaId },
          { id: usuarioA, empresaId: EMPRESA_INICIAL_ID },
        ]),
      );
    });
  });

  it('borrar un usuario borra sus suscripciones push y sigue impedido por su historial de permisos', async function () {
    await enTransaccionSqlRevertida(async function (cliente) {
      const crear = async function (telefono: string) {
        return insertar(cliente, 'usuarios', {
          empresa_id: semilla.empresaId,
          nombre: `Usuario B ${telefono}`,
          telefono,
          contrasena_hash: 'x',
          clase: 'empleado',
          rol_id: await empacadorDe(cliente, semilla.empresaId),
        });
      };
      const conPush = await crear('3990098901');
      const conHistorial = await crear('3990098902');
      const push = await insertar(
        cliente,
        'suscripciones_push',
        FILAS.suscripciones_push(semilla.empresaId, conPush.id, conPush.id),
      );
      await insertar(
        cliente,
        'usuario_permisos_historial',
        FILAS.usuario_permisos_historial(
          semilla.empresaId,
          conHistorial.id,
          semilla.usuarios.dueno.id,
        ),
      );

      await cliente.query('DELETE FROM "usuarios" WHERE "id" = $1', [conPush.id]);
      const borrado = await intentar(cliente, function () {
        return cliente.query('DELETE FROM "usuarios" WHERE "id" = $1', [conHistorial.id]);
      });

      const { rows } = await cliente.query('SELECT 1 FROM "suscripciones_push" WHERE "id" = $1', [
        push.id,
      ]);
      expect(rows).toEqual([]);
      expect(borrado?.code).toBe(CODIGO_LLAVE_FORANEA);
      expect(borrado?.constraint).toBe('usuario_permisos_historial_usuario_id_fkey');
    });
  });

  describe('migración 20261202120000_empresa_usuario_relacion', function () {
    it('solo cambia restricciones, índices y el trigger, sin tocar filas', function () {
      const sql = sqlMigracion();

      expect(sql).not.toMatch(/\b(UPDATE|DELETE|TRUNCATE|INSERT)\b(?! RESTRICT| CASCADE| OF)/i);
      expect(sql).not.toMatch(/NOT VALID|DROP TABLE|DROP COLUMN/i);
      expect(sql).not.toMatch(/asignado_por|realizado_por|telefono|correo/);
    });

    it('al aplicarse sobre filas existentes las valida sin cambiar sus datos', async function () {
      await enTransaccionSqlRevertida(async function (cliente) {
        await revertirContraccionRoles(cliente);
        for (const tabla of TABLAS_RELACION_FASE_6C) {
          await insertar(cliente, tabla, FILAS[tabla](EMPRESA_INICIAL_ID, usuarioA, usuarioA));
        }
        await restaurarEstadoAnterior(cliente);
        const antes = await huellas(cliente);

        await cliente.query(sqlMigracion());

        expect(await huellas(cliente)).toEqual(antes);
        const { rows } = await cliente.query<{ validadas: number }>(
          `SELECT count(*)::int AS "validadas" FROM pg_constraint
           WHERE "conname" = ANY ($1::text[]) AND "convalidated"`,
          [Object.keys(LLAVES_FASE_6C)],
        );
        expect(rows[0].validadas).toBe(3);
      });
    });

    it('falla sin cambiar nada si una fila de B apunta a un usuario de A', async function () {
      await enTransaccionSqlRevertida(async function (cliente) {
        await revertirContraccionRoles(cliente);
        await restaurarEstadoAnterior(cliente);
        await insertar(
          cliente,
          'usuario_permisos',
          FILAS.usuario_permisos(semilla.empresaId, usuarioA, semilla.usuarios.dueno.id),
        );

        const error = await intentar(cliente, function () {
          return cliente.query(sqlMigracion());
        });

        expect(error?.code).toBe(CODIGO_LLAVE_FORANEA);
        expect(error?.constraint).toBe('usuario_permisos_usuario_id_fkey');
        const { rows } = await cliente.query(
          `SELECT 1 FROM pg_trigger WHERE "tgname" = 'usuarios_empresa_inmutable'`,
        );
        expect(rows).toEqual([]);
      });
    });
  });
});
