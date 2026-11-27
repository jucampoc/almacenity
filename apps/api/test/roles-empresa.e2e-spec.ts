import 'dotenv/config';
import pg, { type DatabaseError, type PoolClient } from 'pg';
import { PERMISOS_POR_ROL, type Rol } from '@almacenity/tipos';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { enTransaccionSqlRevertida, insertar, intentar } from './aislamiento/sql-revertido';

const PREFIJO_TELEFONO = '3990054';

interface RolFila {
  id: number;
  nombre: string;
  clase: string;
}

function urlApp(): string {
  const url = process.env.DATABASE_URL;
  if (!url || !new URL(url).pathname.endsWith('_e2e')) {
    throw new Error('Esta prueba solo se ejecuta contra una base _e2e.');
  }
  return url;
}

describe('Roles por empresa: restricciones, triggers y RLS (e2e)', function () {
  let secuencia = 0;

  async function crearEmpresa(cliente: PoolClient, sufijo: string): Promise<number> {
    const { rows } = await cliente.query<{ id: number }>(
      `INSERT INTO "empresas" ("nombre", "identificador", "actualizado_en")
       VALUES ($1, $2, now()) RETURNING "id"`,
      [`Empresa roles ${sufijo}`, `roles-empresa-${sufijo}`],
    );
    return rows[0].id;
  }

  async function rolPredeterminado(
    cliente: PoolClient,
    empresaId: number,
    rol: Rol,
  ): Promise<RolFila> {
    const { rows } = await cliente.query<RolFila>(
      `SELECT "id", "nombre", "clase"::text AS "clase" FROM "roles"
       WHERE "empresa_id" = $1 AND "predeterminado" AND "rol_origen" = $2`,
      [empresaId, rol],
    );
    return rows[0];
  }

  async function crearRolEmpleado(
    cliente: PoolClient,
    empresaId: number,
    nombre: string,
  ): Promise<RolFila> {
    const fila = await insertar(cliente, 'roles', {
      empresa_id: empresaId,
      nombre,
      clase: 'empleado',
    });
    return { id: fila.id, nombre, clase: 'empleado' };
  }

  async function crearUsuario(
    cliente: PoolClient,
    rol: Rol,
    empresaId = EMPRESA_INICIAL_ID,
    extra: Record<string, unknown> = {},
  ) {
    secuencia++;
    return insertar(cliente, 'usuarios', {
      empresa_id: empresaId,
      nombre: `Roles empresa ${secuencia}`,
      telefono: `${PREFIJO_TELEFONO}${String(secuencia).padStart(3, '0')}`,
      contrasena_hash: 'hash',
      rol,
      ...extra,
    });
  }

  async function comoApp<T>(
    empresaId: number | null,
    operacion: (cliente: pg.Client) => Promise<T>,
  ): Promise<T> {
    const cliente = new pg.Client({ connectionString: urlApp() });
    await cliente.connect();
    try {
      await cliente.query('BEGIN');
      if (empresaId !== null) {
        await cliente.query(`SELECT set_config('app.empresa_id', $1, true)`, [String(empresaId)]);
      }
      return await operacion(cliente);
    } finally {
      await cliente.query('ROLLBACK');
      await cliente.end();
    }
  }

  async function fallo(
    cliente: pg.Client,
    sql: string,
    parametros: unknown[] = [],
  ): Promise<DatabaseError | null> {
    await cliente.query('SAVEPOINT intento');
    try {
      await cliente.query(sql, parametros);
      await cliente.query('RELEASE SAVEPOINT intento');
      return null;
    } catch (error) {
      await cliente.query('ROLLBACK TO SAVEPOINT intento');
      return error as DatabaseError;
    }
  }

  describe('roles predeterminados y usuarios existentes', function () {
    it('la empresa inicial tiene sus cinco roles y cada usuario su clase y su rol', async function () {
      await enTransaccionSqlRevertida(async function (cliente) {
        const { rows: roles } = await cliente.query<{ nombre: string }>(
          `SELECT "nombre" FROM "roles" WHERE "empresa_id" = $1 AND "predeterminado" ORDER BY "id"`,
          [EMPRESA_INICIAL_ID],
        );
        expect(
          roles.map(function (fila) {
            return fila.nombre;
          }),
        ).toEqual(['Dueño', 'Encargada', 'Empacador', 'Distribuidor', 'Cliente']);
        const { rows: incoherentes } = await cliente.query(
          `SELECT u."id" FROM "usuarios" u LEFT JOIN "roles" r ON r."id" = u."rol_id"
           WHERE (u."clase" = 'desarrollador') <> (u."rol_id" IS NULL)
             OR (u."rol_id" IS NOT NULL AND (r."empresa_id" <> u."empresa_id" OR r."clase" <> u."clase"))`,
        );
        expect(incoherentes).toEqual([]);
      });
    });

    it('una empresa nueva nace con los roles predeterminados y sus permisos', async function () {
      await enTransaccionSqlRevertida(async function (cliente) {
        const empresaId = await crearEmpresa(cliente, 'nueva');

        for (const rol of ['dueno', 'encargada', 'empacador', 'distribuidor', 'cliente'] as const) {
          const fila = await rolPredeterminado(cliente, empresaId, rol);
          const { rows } = await cliente.query<{ permiso: string }>(
            'SELECT "permiso" FROM "rol_permisos" WHERE "rol_id" = $1 ORDER BY "permiso"',
            [fila.id],
          );
          expect(
            rows.map(function (permiso) {
              return permiso.permiso;
            }),
          ).toEqual([...PERMISOS_POR_ROL[rol]].sort());
        }
      });
    });
  });

  describe('llaves y restricciones', function () {
    it('un usuario no puede tener el rol de otra empresa ni uno de otra clase', async function () {
      await enTransaccionSqlRevertida(async function (cliente) {
        const empresaB = await crearEmpresa(cliente, 'llaves');
        const encargadaB = await rolPredeterminado(cliente, empresaB, 'encargada');
        const duenoA = await rolPredeterminado(cliente, EMPRESA_INICIAL_ID, 'dueno');
        const usuario = await crearUsuario(cliente, 'encargada');

        const ajeno = await intentar(cliente, function () {
          return cliente.query('UPDATE "usuarios" SET "rol_id" = $1 WHERE "id" = $2', [
            encargadaB.id,
            usuario.id,
          ]);
        });
        const otraClase = await intentar(cliente, function () {
          return cliente.query('UPDATE "usuarios" SET "rol_id" = $1 WHERE "id" = $2', [
            duenoA.id,
            usuario.id,
          ]);
        });

        expect(ajeno?.code).toBe('23503');
        expect(otraClase?.code).toBe('23503');
      });
    });

    it('un permiso no puede apuntar al rol de otra empresa', async function () {
      await enTransaccionSqlRevertida(async function (cliente) {
        const empresaB = await crearEmpresa(cliente, 'permiso-ajeno');
        const encargadaA = await rolPredeterminado(cliente, EMPRESA_INICIAL_ID, 'encargada');

        const error = await intentar(cliente, function () {
          return insertar(cliente, 'rol_permisos', {
            empresa_id: empresaB,
            rol_id: encargadaA.id,
            permiso: 'reportes.ver',
          });
        });

        expect(error?.constraint).toBe('rol_permisos_rol_id_fkey');
      });
    });

    it('solo el desarrollador no tiene rol de empresa', async function () {
      await enTransaccionSqlRevertida(async function (cliente) {
        const encargada = await crearUsuario(cliente, 'encargada');
        const desarrollador = await crearUsuario(cliente, 'desarrollador');
        const rolEncargada = await rolPredeterminado(cliente, EMPRESA_INICIAL_ID, 'encargada');

        const sinRol = await intentar(cliente, function () {
          return cliente.query('UPDATE "usuarios" SET "rol_id" = NULL WHERE "id" = $1', [
            encargada.id,
          ]);
        });
        const conRol = await intentar(cliente, function () {
          return cliente.query(
            `UPDATE "usuarios" SET "clase" = 'empleado', "rol_id" = $1 WHERE "id" = $2`,
            [rolEncargada.id, desarrollador.id],
          );
        });

        expect(sinRol?.constraint).toBe('usuarios_rol_segun_clase_check');
        expect(conRol).toBeNull();
        const { rows } = await cliente.query<{ clase: string; rol_id: number | null }>(
          'SELECT "clase"::text AS "clase", "rol_id" FROM "usuarios" WHERE "id" = $1',
          [desarrollador.id],
        );
        expect(rows[0]).toEqual({ clase: 'empleado', rol_id: rolEncargada.id });
      });
    });

    it('los nombres no se repiten sin distinguir mayúsculas y hay un solo Dueño y un solo Cliente', async function () {
      await enTransaccionSqlRevertida(async function (cliente) {
        const repetido = await intentar(cliente, function () {
          return crearRolEmpleado(cliente, EMPRESA_INICIAL_ID, 'eNCARGADA');
        });
        const segundoDueno = await intentar(cliente, function () {
          return insertar(cliente, 'roles', {
            empresa_id: EMPRESA_INICIAL_ID,
            nombre: 'Otro dueño',
            clase: 'dueno',
            protegido: true,
          });
        });
        const desarrollador = await intentar(cliente, function () {
          return insertar(cliente, 'roles', {
            empresa_id: EMPRESA_INICIAL_ID,
            nombre: 'Desarrollo',
            clase: 'desarrollador',
          });
        });
        const empleadoProtegido = await intentar(cliente, function () {
          return insertar(cliente, 'roles', {
            empresa_id: EMPRESA_INICIAL_ID,
            nombre: 'Empleado protegido',
            clase: 'empleado',
            protegido: true,
          });
        });

        expect(repetido?.constraint).toBe('roles_empresa_id_nombre_key');
        expect(segundoDueno?.constraint).toBe('roles_empresa_id_clase_protegida_key');
        expect(desarrollador?.constraint).toBe('roles_clase_de_empresa_check');
        expect(empleadoProtegido?.constraint).toBe('roles_protegido_check');
      });
    });
  });

  describe('clase desarrollador', function () {
    it('el rol de la api no crea un desarrollador ni pone o quita esa clase', async function () {
      const desarrollador = await crearUsuario(await obtenerPropietario(), 'desarrollador');
      const encargada = await crearUsuario(await obtenerPropietario(), 'encargada');
      try {
        await comoApp(EMPRESA_INICIAL_ID, async function (cliente) {
          const crear = await fallo(
            cliente,
            `INSERT INTO "usuarios" ("nombre", "telefono", "contrasena_hash", "rol", "actualizado_en")
             VALUES ('Desarrollador desde la api', $1, 'hash', 'desarrollador', now())`,
            [`${PREFIJO_TELEFONO}900`],
          );
          const ascender = await fallo(
            cliente,
            `UPDATE "usuarios" SET "rol" = 'desarrollador' WHERE "id" = $1`,
            [encargada.id],
          );
          const degradar = await fallo(
            cliente,
            `UPDATE "usuarios" SET "rol" = 'encargada' WHERE "id" = $1`,
            [desarrollador.id],
          );
          const clase = await fallo(
            cliente,
            `UPDATE "usuarios" SET "clase" = 'desarrollador', "rol_id" = NULL WHERE "id" = $1`,
            [encargada.id],
          );
          const editar = await fallo(
            cliente,
            `UPDATE "usuarios" SET "nombre" = 'Desarrollador renombrado', "activo" = false WHERE "id" = $1`,
            [desarrollador.id],
          );

          for (const error of [crear, ascender, degradar, clase]) {
            expect(error?.code).toBe('42501');
            expect(error?.message).toBe('usuarios_clase_desarrollador');
          }
          expect(editar).toBeNull();
        });
      } finally {
        await limpiarUsuarios();
      }
    });
  });

  describe('roles protegidos', function () {
    it('el rol de la api renombra Dueño y Cliente, pero no los borra ni cambia su clase', async function () {
      const duenoA = await rolPredeterminado(
        await obtenerPropietario(),
        EMPRESA_INICIAL_ID,
        'dueno',
      );
      const clienteA = await rolPredeterminado(
        await obtenerPropietario(),
        EMPRESA_INICIAL_ID,
        'cliente',
      );
      await comoApp(EMPRESA_INICIAL_ID, async function (cliente) {
        const renombrar = await fallo(
          cliente,
          `UPDATE "roles" SET "nombre" = 'Propietario' WHERE "id" = $1`,
          [duenoA.id],
        );
        const renombrarCliente = await fallo(
          cliente,
          `UPDATE "roles" SET "nombre" = 'Tienda' WHERE "id" = $1`,
          [clienteA.id],
        );
        const borrar = await fallo(cliente, 'DELETE FROM "roles" WHERE "id" = $1', [duenoA.id]);
        const borrarCliente = await fallo(cliente, 'DELETE FROM "roles" WHERE "id" = $1', [
          clienteA.id,
        ]);
        const clase = await fallo(
          cliente,
          `UPDATE "roles" SET "clase" = 'empleado', "protegido" = false WHERE "id" = $1`,
          [clienteA.id],
        );

        expect(renombrar).toBeNull();
        expect(renombrarCliente).toBeNull();
        for (const error of [borrar, borrarCliente, clase]) {
          expect(error?.message).toBe('roles_protegido');
        }
      });
    });

    it('un rol de empleado se borra sin usuarios y no se borra con usuarios, aunque estén inactivos', async function () {
      await enTransaccionSqlRevertida(async function (cliente) {
        const libre = await crearRolEmpleado(cliente, EMPRESA_INICIAL_ID, 'Rol libre');
        const ocupado = await crearRolEmpleado(cliente, EMPRESA_INICIAL_ID, 'Rol ocupado');
        const usuario = await crearUsuario(cliente, 'encargada');
        await cliente.query(
          'UPDATE "usuarios" SET "rol_id" = $1, "activo" = false WHERE "id" = $2',
          [ocupado.id, usuario.id],
        );

        const borrarLibre = await intentar(cliente, function () {
          return cliente.query('DELETE FROM "roles" WHERE "id" = $1', [libre.id]);
        });
        const borrarOcupado = await intentar(cliente, function () {
          return cliente.query('DELETE FROM "roles" WHERE "id" = $1', [ocupado.id]);
        });

        expect(borrarLibre).toBeNull();
        expect(borrarOcupado?.constraint).toBe('usuarios_rol_id_fkey');
      });
    });
  });

  describe('permisos de cada rol', function () {
    it('valida el ámbito de cada permiso según la clase del rol (D12, D13, D15)', async function () {
      const propietario = await obtenerPropietario();
      const dueno = await rolPredeterminado(propietario, EMPRESA_INICIAL_ID, 'dueno');
      const clienteRol = await rolPredeterminado(propietario, EMPRESA_INICIAL_ID, 'cliente');
      const encargada = await rolPredeterminado(propietario, EMPRESA_INICIAL_ID, 'encargada');
      const empacador = await rolPredeterminado(propietario, EMPRESA_INICIAL_ID, 'empacador');
      await comoApp(EMPRESA_INICIAL_ID, async function (cliente) {
        async function agregar(rolId: number, permiso: string) {
          return fallo(
            cliente,
            `INSERT INTO "rol_permisos" ("empresa_id", "rol_id", "permiso", "actualizado_en")
             VALUES ($1, $2, $3, now())`,
            [EMPRESA_INICIAL_ID, rolId, permiso],
          );
        }
        async function quitar(rolId: number, permiso: string) {
          return fallo(
            cliente,
            'DELETE FROM "rol_permisos" WHERE "rol_id" = $1 AND "permiso" = $2',
            [rolId, permiso],
          );
        }

        for (const [rolId, permiso] of [
          [dueno.id, 'permisos.administrar'],
          [encargada.id, 'permisos.administrar'],
          [encargada.id, 'usuarios.gestionar'],
          [encargada.id, 'roles.administrar'],
          [encargada.id, 'mis_pedidos.ver'],
          [dueno.id, 'mis_pedidos.crear'],
          [clienteRol.id, 'productos.ver'],
        ] as const) {
          expect([permiso, (await agregar(rolId, permiso))?.message]).toEqual([
            permiso,
            'rol_permisos_ambito',
          ]);
        }
        for (const permiso of ['reportes.ver', 'auditoria.ver', 'costos.ver']) {
          expect(await agregar(empacador.id, permiso)).toBeNull();
        }
        expect((await quitar(dueno.id, 'usuarios.gestionar'))?.message).toBe(
          'rol_permisos_protegido',
        );
        expect((await quitar(dueno.id, 'roles.administrar'))?.message).toBe(
          'rol_permisos_protegido',
        );
        expect(await quitar(dueno.id, 'reportes.ver')).toBeNull();
        expect((await quitar(clienteRol.id, 'mis_pedidos.ver'))?.message).toBe(
          'rol_permisos_protegido',
        );
        expect(
          (
            await fallo(
              cliente,
              `UPDATE "rol_permisos" SET "permiso" = 'alertas.ver' WHERE "rol_id" = $1 AND "permiso" = 'productos.ver'`,
              [encargada.id],
            )
          )?.message,
        ).toBe('rol_permisos_inmutable');
      });
    });

    it('el historial de roles no se modifica ni se borra, tampoco como propietario', async function () {
      await enTransaccionSqlRevertida(async function (cliente) {
        const cambiar = await intentar(cliente, function () {
          return cliente.query(`UPDATE "roles_historial" SET "nombre_rol" = 'x'`);
        });
        const borrar = await intentar(cliente, function () {
          return cliente.query('DELETE FROM "roles_historial"');
        });

        expect(cambiar?.message).toBe('roles_historial_inmutable');
        expect(borrar?.message).toBe('roles_historial_inmutable');
      });
    });
  });

  describe('RLS', function () {
    it('el rol de la api solo ve los roles, permisos e historial de su empresa', async function () {
      const propietario = await obtenerPropietario();
      const empresaB = await crearEmpresaPersistente(propietario);
      try {
        const encargadaB = await rolPredeterminado(propietario, empresaB, 'encargada');
        for (const tabla of ['roles', 'rol_permisos', 'roles_historial']) {
          const deA = await comoApp(EMPRESA_INICIAL_ID, async function (cliente) {
            const { rows } = await cliente.query<{ empresa_id: number }>(
              `SELECT DISTINCT "empresa_id" FROM "${tabla}"`,
            );
            return rows;
          });
          const sinContexto = await comoApp(null, async function (cliente) {
            const { rows } = await cliente.query<{ uno: number }>(
              `SELECT 1 AS "uno" FROM "${tabla}"`,
            );
            return rows;
          });
          expect([tabla, deA]).toEqual([tabla, [{ empresa_id: EMPRESA_INICIAL_ID }]]);
          expect([tabla, sinContexto]).toEqual([tabla, []]);
        }
        await comoApp(EMPRESA_INICIAL_ID, async function (cliente) {
          const insertarAjeno = await fallo(
            cliente,
            `INSERT INTO "roles" ("empresa_id", "nombre", "clase", "actualizado_en")
             VALUES ($1, 'Rol ajeno', 'empleado', now())`,
            [empresaB],
          );
          const cambiarAjeno = await cliente.query(
            `UPDATE "roles" SET "nombre" = 'Cambiado desde A' WHERE "id" = $1`,
            [encargadaB.id],
          );
          const permisoAjeno = await fallo(
            cliente,
            `INSERT INTO "rol_permisos" ("empresa_id", "rol_id", "permiso", "actualizado_en")
             VALUES ($1, $2, 'reportes.ver', now())`,
            [empresaB, encargadaB.id],
          );

          expect(insertarAjeno?.code).toBe('42501');
          expect(cambiarAjeno.rowCount).toBe(0);
          expect(permisoAjeno?.code).toBe('42501');
        });
      } finally {
        await borrarEmpresaPersistente(propietario, empresaB);
      }
    });
  });

  describe('transición hasta la fase 25', function () {
    it('la api sigue escribiendo el rol y la base asigna la clase y el rol predeterminado', async function () {
      const propietario = await obtenerPropietario();
      const encargada = await rolPredeterminado(propietario, EMPRESA_INICIAL_ID, 'encargada');
      const distribuidor = await rolPredeterminado(propietario, EMPRESA_INICIAL_ID, 'distribuidor');
      const cliente = await rolPredeterminado(propietario, EMPRESA_INICIAL_ID, 'cliente');
      await comoApp(EMPRESA_INICIAL_ID, async function (conexion) {
        const { rows } = await conexion.query<{ id: number; clase: string; rol_id: number }>(
          `INSERT INTO "usuarios" ("nombre", "telefono", "contrasena_hash", "rol", "actualizado_en")
           VALUES ('Transición', $1, 'hash', 'encargada', now())
           RETURNING "id", "clase"::text AS "clase", "rol_id"`,
          [`${PREFIJO_TELEFONO}901`],
        );
        expect(rows[0]).toMatchObject({ clase: 'empleado', rol_id: encargada.id });

        const { rows: cambiado } = await conexion.query<{ clase: string; rol_id: number }>(
          `UPDATE "usuarios" SET "rol" = 'distribuidor' WHERE "id" = $1
           RETURNING "clase"::text AS "clase", "rol_id"`,
          [rows[0].id],
        );
        expect(cambiado[0]).toEqual({ clase: 'empleado', rol_id: distribuidor.id });

        const { rows: renombrado } = await conexion.query<{ rol_id: number }>(
          `UPDATE "usuarios" SET "nombre" = 'Transición renombrada' WHERE "id" = $1 RETURNING "rol_id"`,
          [rows[0].id],
        );
        expect(renombrado[0].rol_id).toBe(distribuidor.id);

        const { rows: deCliente } = await conexion.query<{ clase: string; rol_id: number }>(
          `INSERT INTO "usuarios" ("nombre", "telefono", "contrasena_hash", "rol", "actualizado_en")
           VALUES ('Transición cliente', $1, 'hash', 'cliente', now())
           RETURNING "clase"::text AS "clase", "rol_id"`,
          [`${PREFIJO_TELEFONO}902`],
        );
        expect(deCliente[0]).toEqual({ clase: 'cliente', rol_id: cliente.id });
      });
    });

    it('cambiar el nombre u otros datos no saca al usuario de su rol derivado', async function () {
      await enTransaccionSqlRevertida(async function (cliente) {
        const derivado = await crearRolEmpleado(cliente, EMPRESA_INICIAL_ID, 'Empacador (prueba)');
        const usuario = await crearUsuario(cliente, 'empacador');
        await cliente.query('UPDATE "usuarios" SET "rol_id" = $1 WHERE "id" = $2', [
          derivado.id,
          usuario.id,
        ]);

        const { rows } = await cliente.query<{ rol_id: number }>(
          `UPDATE "usuarios" SET "nombre" = 'Otro nombre', "activo" = false WHERE "id" = $1 RETURNING "rol_id"`,
          [usuario.id],
        );

        expect(rows[0].rol_id).toBe(derivado.id);
      });
    });
  });

  let propietarioCompartido: pg.Client | null = null;

  async function obtenerPropietario(): Promise<PoolClient> {
    if (!propietarioCompartido) {
      propietarioCompartido = new pg.Client({
        connectionString: process.env.DATABASE_URL_MIGRACIONES,
      });
      await propietarioCompartido.connect();
    }
    return propietarioCompartido as unknown as PoolClient;
  }

  async function crearEmpresaPersistente(cliente: PoolClient): Promise<number> {
    return crearEmpresa(cliente, `rls-${Date.now()}`);
  }

  async function borrarEmpresaPersistente(cliente: PoolClient, empresaId: number): Promise<void> {
    await cliente.query('BEGIN');
    await cliente.query(
      'ALTER TABLE "roles_historial" DISABLE TRIGGER "roles_historial_inmutable"',
    );
    await cliente.query('DELETE FROM "roles_historial" WHERE "empresa_id" = $1', [empresaId]);
    await cliente.query('ALTER TABLE "roles_historial" ENABLE TRIGGER "roles_historial_inmutable"');
    await cliente.query('DELETE FROM "rol_permisos" WHERE "empresa_id" = $1', [empresaId]);
    await cliente.query('DELETE FROM "roles" WHERE "empresa_id" = $1', [empresaId]);
    await cliente.query('DELETE FROM "empresas" WHERE "id" = $1', [empresaId]);
    await cliente.query('COMMIT');
  }

  async function limpiarUsuarios(): Promise<void> {
    const propietario = await obtenerPropietario();
    await propietario.query(`DELETE FROM "usuarios" WHERE "telefono" LIKE $1`, [
      `${PREFIJO_TELEFONO}%`,
    ]);
  }

  afterAll(async function () {
    await limpiarUsuarios();
    if (propietarioCompartido) {
      await propietarioCompartido.end();
    }
  });
});
