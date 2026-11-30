import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import pg, { type DatabaseError, type PoolClient } from 'pg';
import {
  calcularPermisosDeRol,
  PERMISOS_ROL_PREDETERMINADO,
  ROLES_PREDETERMINADOS,
  type ClaseUsuario,
} from '@almacenity/tipos';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import {
  MIGRACION_CONTRACCION_ROLES,
  revertirContraccionRoles,
} from './aislamiento/estado-anterior-roles';
import { enTransaccionSqlRevertida, insertar, intentar } from './aislamiento/sql-revertido';
import {
  borrarHistorialPermisosDePrueba,
  clientePropietario,
  usuarioDeEmpresaInicial,
} from './propietario';

const PREFIJO_TELEFONO = '3990058';
const HISTORIAL = 'usuario_permisos_historial';

function sqlMigracion(): string {
  return readFileSync(
    join(__dirname, '..', 'prisma', 'migrations', MIGRACION_CONTRACCION_ROLES, 'migration.sql'),
    'utf8',
  );
}

function urlApp(): string {
  const url = process.env.DATABASE_URL;
  if (!url || !new URL(url).pathname.endsWith('_e2e')) {
    throw new Error('Esta prueba solo se ejecuta contra una base _e2e.');
  }
  return url;
}

async function huellaHistorial(cliente: PoolClient): Promise<string> {
  const { rows } = await cliente.query<{ huella: string }>(
    `SELECT count(*)::int || ':' || md5(coalesce(string_agg(to_jsonb(h)::text, '|' ORDER BY h."id"), '')) AS "huella"
     FROM "${HISTORIAL}" h`,
  );
  return rows[0].huella;
}

async function permisosEfectivos(cliente: PoolClient): Promise<Map<number, string[]>> {
  const { rows } = await cliente.query<{
    id: number;
    clase: ClaseUsuario;
    rol_id: number | null;
    permisos: string[];
  }>(
    `SELECT u."id", u."clase"::text AS "clase", u."rol_id",
       coalesce(array_agg(rp."permiso") FILTER (WHERE rp."id" IS NOT NULL), '{}') AS "permisos"
     FROM "usuarios" u
     LEFT JOIN "rol_permisos" rp ON rp."rol_id" = u."rol_id" AND rp."empresa_id" = u."empresa_id"
     GROUP BY u."id"`,
  );
  return new Map(
    rows.map(function (fila) {
      return [
        fila.id,
        [`${fila.clase}:${fila.rol_id}`, ...calcularPermisosDeRol(fila.clase, fila.permisos)],
      ];
    }),
  );
}

async function existe(cliente: PoolClient, consulta: string): Promise<boolean> {
  const { rows } = await cliente.query(consulta);
  return rows.length > 0;
}

function existeColumnaRol(cliente: PoolClient): Promise<boolean> {
  return existe(
    cliente,
    `SELECT 1 FROM information_schema.columns WHERE table_name = 'usuarios' AND column_name = 'rol'`,
  );
}

function existeTablaAjustes(cliente: PoolClient): Promise<boolean> {
  return existe(cliente, `SELECT 1 FROM pg_tables WHERE tablename = 'usuario_permisos'`);
}

describe('Migración de contracción de los roles por empresa (e2e)', function () {
  let secuencia = 0;
  let idAutor: number;

  beforeAll(async function () {
    const prisma = clientePropietario();
    idAutor = (
      await prisma.usuario.findUniqueOrThrow({ where: usuarioDeEmpresaInicial('3000000001') })
    ).id;
    await prisma.usuarioPermisoHistorial.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        usuarioId: idAutor,
        permiso: 'alertas.ver',
        accion: 'conceder',
        realizadoPorId: idAutor,
      },
    });
  });

  afterAll(async function () {
    await borrarHistorialPermisosDePrueba({ usuarioId: idAutor, permiso: 'alertas.ver' });
  });

  async function crearEmpleado(
    cliente: PoolClient,
    conRolAnterior = false,
  ): Promise<{ id: number; rolId: number }> {
    secuencia++;
    const { rows } = await cliente.query<{ id: number }>(
      `SELECT "id" FROM "roles" WHERE "empresa_id" = $1 AND "predeterminado" AND "rol_origen" = 'empacador'`,
      [EMPRESA_INICIAL_ID],
    );
    const usuario = await insertar(cliente, 'usuarios', {
      empresa_id: EMPRESA_INICIAL_ID,
      nombre: `Contracción roles ${secuencia}`,
      telefono: `${PREFIJO_TELEFONO}${String(secuencia).padStart(3, '0')}`,
      contrasena_hash: 'hash',
      clase: 'empleado',
      rol_id: rows[0].id,
      ...(conRolAnterior ? { rol: 'empacador' } : {}),
    });
    return { id: usuario.id, rolId: rows[0].id };
  }

  async function registrarAjuste(
    cliente: PoolClient,
    usuarioId: number,
    permiso: string,
    tipo: 'concedido' | 'quitado',
    conHistorial: boolean,
  ): Promise<void> {
    await insertar(cliente, 'usuario_permisos', {
      empresa_id: EMPRESA_INICIAL_ID,
      usuario_id: usuarioId,
      permiso,
      tipo,
      asignado_por: usuarioId,
    });
    if (conHistorial) {
      await insertar(cliente, HISTORIAL, {
        empresa_id: EMPRESA_INICIAL_ID,
        usuario_id: usuarioId,
        permiso,
        accion: tipo === 'concedido' ? 'conceder' : 'quitar',
        realizado_por: usuarioId,
      });
    }
  }

  it('la verificación de los ajustes va antes de cualquier cambio y la migración no toca el historial', function () {
    const sql = sqlMigracion();
    const verificacion = sql.indexOf('migracion_ajustes_sin_historial');
    const primerCambio = sql.search(/\b(DROP|ALTER|CREATE (OR REPLACE )?(FUNCTION|TRIGGER))\b/);

    expect(verificacion).toBeGreaterThan(0);
    expect(verificacion).toBeLessThan(primerCambio);
    expect(sql).not.toMatch(
      /(DELETE FROM|UPDATE|TRUNCATE|DROP TABLE|ALTER TABLE) "usuario_permisos_historial"/,
    );
  });

  describe('sobre la base migrada', function () {
    it('ya no existen el rol fijo, la tabla de ajustes ni sus tipos, y el origen de los roles es texto', async function () {
      await enTransaccionSqlRevertida(async function (cliente) {
        expect(await existeColumnaRol(cliente)).toBe(false);
        expect(await existeTablaAjustes(cliente)).toBe(false);
        const { rows: tipos } = await cliente.query(
          `SELECT "typname" FROM pg_type WHERE "typname" IN ('rol', 'tipo_permiso_usuario')`,
        );
        expect(tipos).toEqual([]);
        const { rows: origen } = await cliente.query<{ tipo: string }>(
          `SELECT "data_type" AS "tipo" FROM information_schema.columns
           WHERE table_name = 'roles' AND column_name = 'rol_origen'`,
        );
        expect(origen).toEqual([{ tipo: 'text' }]);
        const intento = await intentar(cliente, function () {
          return insertar(cliente, 'roles', {
            empresa_id: EMPRESA_INICIAL_ID,
            nombre: 'Origen inválido',
            clase: 'empleado',
            rol_origen: 'desarrollador',
          });
        });
        expect(intento?.constraint).toBe('roles_rol_origen_check');
      });
    });

    it('la plantilla de roles predeterminados coincide con PERMISOS_ROL_PREDETERMINADO y crea los roles de una empresa nueva', async function () {
      await enTransaccionSqlRevertida(async function (cliente) {
        const { rows } = await cliente.query<{ rol_origen: string; permiso: string }>(
          `SELECT "rol_origen", "permiso" FROM "roles_permisos_predeterminados"()`,
        );
        for (const rol of ROLES_PREDETERMINADOS) {
          expect(
            rows
              .filter(function (fila) {
                return fila.rol_origen === rol;
              })
              .map(function (fila) {
                return fila.permiso;
              }),
          ).toEqual([...PERMISOS_ROL_PREDETERMINADO[rol]]);
        }

        const empresa = await cliente.query<{ id: number }>(
          `INSERT INTO "empresas" ("nombre", "identificador", "actualizado_en")
           VALUES ('Empresa contracción', 'empresa-contraccion', now()) RETURNING "id"`,
        );
        const { rows: roles } = await cliente.query<{ rol_origen: string; permisos: number }>(
          `SELECT r."rol_origen", count(rp."id")::int AS "permisos"
           FROM "roles" r LEFT JOIN "rol_permisos" rp ON rp."rol_id" = r."id"
           WHERE r."empresa_id" = $1 AND r."predeterminado"
           GROUP BY r."id" ORDER BY r."id"`,
          [empresa.rows[0].id],
        );
        expect(roles).toEqual(
          ROLES_PREDETERMINADOS.map(function (rol) {
            return { rol_origen: rol, permisos: PERMISOS_ROL_PREDETERMINADO[rol].length };
          }),
        );
      });
    });

    it('el historial de permisos es de solo lectura para la api y no se modifica ni se borra', async function () {
      await enTransaccionSqlRevertida(async function (cliente) {
        const empleado = await crearEmpleado(cliente);
        const entrada = await insertar(cliente, HISTORIAL, {
          empresa_id: EMPRESA_INICIAL_ID,
          usuario_id: empleado.id,
          permiso: 'costos.ver',
          accion: 'conceder',
          realizado_por: empleado.id,
        });

        const cambiar = await intentar(cliente, function () {
          return cliente.query(`UPDATE "${HISTORIAL}" SET "permiso" = 'otro' WHERE "id" = $1`, [
            entrada.id,
          ]);
        });
        const borrar = await intentar(cliente, function () {
          return cliente.query(`DELETE FROM "${HISTORIAL}" WHERE "id" = $1`, [entrada.id]);
        });
        const vaciar = await intentar(cliente, function () {
          return cliente.query(`TRUNCATE "${HISTORIAL}"`);
        });

        for (const error of [cambiar, borrar, vaciar]) {
          expect(error?.message).toBe('usuario_permisos_historial_inmutable');
        }
      });

      const app = new pg.Client({ connectionString: urlApp() });
      await app.connect();
      try {
        await app.query('BEGIN');
        await app.query(`SELECT set_config('app.empresa_id', $1, true)`, [
          String(EMPRESA_INICIAL_ID),
        ]);
        await app.query(`SELECT count(*) FROM "${HISTORIAL}"`);
        const errores: (DatabaseError | null)[] = [];
        for (const sentencia of [
          `INSERT INTO "${HISTORIAL}" ("empresa_id", "usuario_id", "permiso", "accion", "realizado_por", "actualizado_en")
           SELECT 1, "id", 'costos.ver', 'conceder', "id", now() FROM "usuarios" LIMIT 1`,
          `UPDATE "${HISTORIAL}" SET "permiso" = "permiso"`,
          `DELETE FROM "${HISTORIAL}"`,
        ]) {
          await app.query('SAVEPOINT intento');
          try {
            await app.query(sentencia);
            errores.push(null);
          } catch (error) {
            errores.push(error as DatabaseError);
          }
          await app.query('ROLLBACK TO SAVEPOINT intento');
        }
        for (const error of errores) {
          expect(error?.code).toBe('42501');
        }
      } finally {
        await app.query('ROLLBACK');
        await app.end();
      }
    });
  });

  describe('al aplicarse sobre el estado de la fase 25', function () {
    it('borra los ajustes y el rol fijo sin perder historial ni cambiar los permisos efectivos de nadie', async function () {
      await enTransaccionSqlRevertida(async function (cliente) {
        await revertirContraccionRoles(cliente);
        expect(await existeColumnaRol(cliente)).toBe(true);
        expect(await existeTablaAjustes(cliente)).toBe(true);
        const conAjustes = await crearEmpleado(cliente, true);
        await registrarAjuste(cliente, conAjustes.id, 'reportes.ver', 'concedido', true);
        await registrarAjuste(cliente, conAjustes.id, 'productos.ver', 'quitado', true);
        await insertar(cliente, HISTORIAL, {
          empresa_id: EMPRESA_INICIAL_ID,
          usuario_id: conAjustes.id,
          permiso: 'costos.ver',
          accion: 'restablecer',
          realizado_por: conAjustes.id,
        });
        const historialAntes = await huellaHistorial(cliente);
        const permisosAntes = await permisosEfectivos(cliente);

        await cliente.query(sqlMigracion());

        expect(await huellaHistorial(cliente)).toBe(historialAntes);
        expect(historialAntes.startsWith('0:')).toBe(false);
        expect(await permisosEfectivos(cliente)).toEqual(permisosAntes);
        expect(await existeColumnaRol(cliente)).toBe(false);
        expect(await existeTablaAjustes(cliente)).toBe(false);
      });
    });

    it('se detiene sin cambiar nada si un ajuste no tiene su acción en el historial', async function () {
      await enTransaccionSqlRevertida(async function (cliente) {
        await revertirContraccionRoles(cliente);
        const sinHistorial = await crearEmpleado(cliente, true);
        await registrarAjuste(cliente, sinHistorial.id, 'reportes.ver', 'concedido', false);
        const historialAntes = await huellaHistorial(cliente);

        const error = await intentar(cliente, function () {
          return cliente.query(sqlMigracion());
        });

        expect(error?.code).toBe('23514');
        expect(error?.message).toBe('migracion_ajustes_sin_historial');
        expect(error?.detail).toBe(
          `1 ajustes sin su acción en el historial: empresa ${EMPRESA_INICIAL_ID} usuario ${sinHistorial.id} permiso reportes.ver`,
        );
        expect(error?.detail).not.toMatch(new RegExp(PREFIJO_TELEFONO));
        expect(await existeColumnaRol(cliente)).toBe(true);
        expect(await existeTablaAjustes(cliente)).toBe(true);
        expect(await huellaHistorial(cliente)).toBe(historialAntes);
      });
    });

    it('la reversión documentada restaura el rol de cada usuario desde su rol de empresa', async function () {
      await enTransaccionSqlRevertida(async function (cliente) {
        const empleado = await crearEmpleado(cliente);
        await revertirContraccionRoles(cliente);

        const { rows } = await cliente.query<{ rol: string }>(
          `SELECT "rol"::text AS "rol" FROM "usuarios" WHERE "id" = $1`,
          [empleado.id],
        );
        expect(rows).toEqual([{ rol: 'empacador' }]);
        const { rows: sinRol } = await cliente.query(
          `SELECT 1 FROM "usuarios" WHERE "rol" IS NULL`,
        );
        expect(sinRol).toEqual([]);
      });
    });
  });
});
