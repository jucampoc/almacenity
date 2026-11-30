import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import type { DatabaseError, Pool, PoolClient } from 'pg';
import { AppModule } from './../src/app.module';
import { PrismaService } from './../src/prisma/prisma.service';
import { poolPropietario } from './propietario';

const PRIVILEGIO_INSUFICIENTE = '42501';
const TABLAS_APP = [
  'usuarios',
  'usuario_permisos_historial',
  'suscripciones_push',
  'clientes',
  'categorias',
  'cuartos',
  'ubicaciones',
  'productos',
  'variantes',
  'producto_fotos',
  'precios',
  'movimientos_inventario',
  'pedidos',
  'pedido_detalles',
  'facturas',
  'factura_cuotas',
  'pagos',
  'cuadres_efectivo',
  'excepciones_pago',
  'excepciones_pago_eventos',
  'reembolsos_pago',
  'devoluciones',
  'devolucion_fotos',
];

interface Atributos {
  rol: string;
  superusuario: boolean;
  ignoraRls: boolean;
  creaRoles: boolean;
  creaBases: boolean;
  replica: boolean;
}

async function conCliente<T>(pool: Pool, operacion: (cliente: PoolClient) => Promise<T>) {
  const cliente = await pool.connect();
  try {
    return await operacion(cliente);
  } finally {
    cliente.release();
  }
}

async function atributos(cliente: PoolClient): Promise<Atributos> {
  const { rows } = await cliente.query<Atributos>(
    `SELECT rolname AS "rol", rolsuper AS "superusuario", rolbypassrls AS "ignoraRls",
            rolcreaterole AS "creaRoles", rolcreatedb AS "creaBases", rolreplication AS "replica"
     FROM pg_roles WHERE rolname = current_user`,
  );
  return rows[0];
}

async function fallaPorPrivilegio(cliente: PoolClient, sentencia: string): Promise<DatabaseError> {
  await cliente.query('BEGIN');
  try {
    await cliente.query(sentencia);
  } catch (error) {
    return error as DatabaseError;
  } finally {
    await cliente.query('ROLLBACK');
  }
  throw new Error(`La sentencia debía fallar: ${sentencia}`);
}

describe('Privilegios de los roles de base de datos (e2e)', function () {
  let app: NestExpressApplication;
  let poolApp: Pool;
  let rolApp: string;
  let rolMigraciones: string;

  beforeAll(async function () {
    const modulo: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    await app.init();
    poolApp = app.get(PrismaService).pool;
    rolApp = (await conCliente(poolApp, atributos)).rol;
    rolMigraciones = (await conCliente(poolPropietario(), atributos)).rol;
  });

  afterAll(async function () {
    await app.close();
  });

  it('la api se conecta con un rol sin superusuario, BYPASSRLS, CREATEROLE, CREATEDB ni replicación', async function () {
    const propios = await conCliente(poolApp, atributos);

    expect(propios).toEqual({
      rol: rolApp,
      superusuario: false,
      ignoraRls: false,
      creaRoles: false,
      creaBases: false,
      replica: false,
    });
    expect(rolApp).not.toBe(rolMigraciones);
  });

  it('el rol de la api no es dueño de la base, del esquema ni de ningún objeto, ni miembro del rol de migraciones', async function () {
    const [fila] = await conCliente(poolApp, async function (cliente) {
      const { rows } = await cliente.query<{
        objetos: number;
        tipos: number;
        funciones: number;
        esquemas: number;
        base: boolean;
        miembro: boolean;
      }>(
        `SELECT
           (SELECT count(*)::int FROM pg_class WHERE relowner = r.oid) AS "objetos",
           (SELECT count(*)::int FROM pg_type WHERE typowner = r.oid) AS "tipos",
           (SELECT count(*)::int FROM pg_proc WHERE proowner = r.oid) AS "funciones",
           (SELECT count(*)::int FROM pg_namespace WHERE nspowner = r.oid) AS "esquemas",
           (SELECT datdba = r.oid FROM pg_database WHERE datname = current_database()) AS "base",
           pg_has_role(r.oid, $1, 'MEMBER') AS "miembro"
         FROM pg_roles r WHERE r.rolname = current_user`,
        [rolMigraciones],
      );
      return rows;
    });

    expect(fila).toEqual({
      objetos: 0,
      tipos: 0,
      funciones: 0,
      esquemas: 0,
      base: false,
      miembro: false,
    });
  });

  it('el rol de la api solo lee y escribe filas: sin CREATE en el esquema, TRUNCATE, REFERENCES ni TRIGGER', async function () {
    const privilegios = await conCliente(poolApp, async function (cliente) {
      const { rows } = await cliente.query<{
        tabla: string;
        seleccionar: boolean;
        insertar: boolean;
        actualizar: boolean;
        borrar: boolean;
        vaciar: boolean;
        referenciar: boolean;
        disparar: boolean;
      }>(
        `SELECT t AS "tabla",
                has_table_privilege(current_user, t, 'SELECT') AS "seleccionar",
                has_table_privilege(current_user, t, 'INSERT') AS "insertar",
                has_table_privilege(current_user, t, 'UPDATE') AS "actualizar",
                has_table_privilege(current_user, t, 'DELETE') AS "borrar",
                has_table_privilege(current_user, t, 'TRUNCATE') AS "vaciar",
                has_table_privilege(current_user, t, 'REFERENCES') AS "referenciar",
                has_table_privilege(current_user, t, 'TRIGGER') AS "disparar"
         FROM unnest($1::text[]) AS t`,
        [[...TABLAS_APP, 'empresas', '_prisma_migrations']],
      );
      const esquema = await cliente.query<{ uso: boolean; crear: boolean }>(
        `SELECT has_schema_privilege('public', 'USAGE') AS "uso",
                has_schema_privilege('public', 'CREATE') AS "crear"`,
      );
      const secuencias = await cliente.query<{ sinUso: number; conUpdate: number }>(
        `SELECT count(*) FILTER (WHERE NOT has_sequence_privilege(c.oid, 'USAGE'))::int AS "sinUso",
                count(*) FILTER (WHERE has_sequence_privilege(c.oid, 'UPDATE'))::int AS "conUpdate"
         FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public' AND c.relkind = 'S'`,
      );
      return { tablas: rows, esquema: esquema.rows[0], secuencias: secuencias.rows[0] };
    });

    const lecturaEscritura = {
      seleccionar: true,
      insertar: true,
      actualizar: true,
      borrar: true,
      vaciar: false,
      referenciar: false,
      disparar: false,
    };
    expect(privilegios.tablas).toEqual([
      ...TABLAS_APP.map(function (tabla) {
        return { tabla, ...lecturaEscritura };
      }),
      {
        tabla: 'empresas',
        ...lecturaEscritura,
        insertar: false,
        actualizar: false,
        borrar: false,
      },
      {
        tabla: '_prisma_migrations',
        seleccionar: false,
        insertar: false,
        actualizar: false,
        borrar: false,
        vaciar: false,
        referenciar: false,
        disparar: false,
      },
    ]);
    expect(privilegios.esquema).toEqual({ uso: true, crear: false });
    expect(privilegios.secuencias).toEqual({ sinUso: 0, conUpdate: 0 });
  });

  it.each([
    ['crear una tabla', 'CREATE TABLE prueba_privilegios (id int)'],
    ['agregar una columna', 'ALTER TABLE productos ADD COLUMN prueba int'],
    ['quitar una restricción', 'ALTER TABLE productos DROP CONSTRAINT productos_codigo_key'],
    ['crear un índice', 'CREATE INDEX prueba_privilegios ON productos (nombre)'],
    ['borrar una tabla', 'DROP TABLE devolucion_fotos'],
    [
      'desactivar un trigger',
      'ALTER TABLE reembolsos_pago DISABLE TRIGGER reembolsos_pago_inmutables',
    ],
    ['activar RLS', 'ALTER TABLE productos ENABLE ROW LEVEL SECURITY'],
    ['vaciar una tabla', 'TRUNCATE devolucion_fotos'],
    [
      'crear una función',
      'CREATE FUNCTION prueba_privilegios() RETURNS int AS $$ SELECT 1 $$ LANGUAGE sql',
    ],
    ['cambiar el propietario', 'ALTER TABLE productos OWNER TO CURRENT_USER'],
    ['crear una empresa', "INSERT INTO empresas (nombre, identificador) VALUES ('Otra', 'otra')"],
    ['leer el historial de migraciones', 'SELECT * FROM _prisma_migrations'],
  ])('el rol de la api no puede %s', async function (_caso, sentencia) {
    const error = await conCliente(poolApp, function (cliente) {
      return fallaPorPrivilegio(cliente, sentencia);
    });

    expect(error.code).toBe(PRIVILEGIO_INSUFICIENTE);
  });

  it('el rol de la api no puede permitir varias empresas en la base', async function () {
    const error = await conCliente(poolApp, async function (cliente) {
      const { rows } = await cliente.query<{ base: string }>('SELECT current_database() AS "base"');
      return fallaPorPrivilegio(
        cliente,
        `ALTER DATABASE ${cliente.escapeIdentifier(rows[0].base)} SET almacenity.permitir_varias_empresas = 'on'`,
      );
    });

    expect(error.code).toBe(PRIVILEGIO_INSUFICIENTE);
  });

  it('el rol de la api no puede adoptar el rol de migraciones', async function () {
    const error = await conCliente(poolApp, function (cliente) {
      return fallaPorPrivilegio(cliente, `SET ROLE ${rolMigraciones}`);
    });

    expect(error.code).toBe(PRIVILEGIO_INSUFICIENTE);
  });

  it('el rol de la api hace las operaciones normales: insertar con secuencia, actualizar, leer, borrar y bloquear', async function () {
    const resultado = await conCliente(poolApp, async function (cliente) {
      await cliente.query('BEGIN');
      try {
        await cliente.query("SELECT set_config('app.empresa_id', '1', true)");
        const creada = await cliente.query<{ id: number }>(
          `INSERT INTO categorias (empresa_id, nombre, actualizado_en)
           VALUES (1, 'Categoría de privilegios', now())
           RETURNING id`,
        );
        const id = creada.rows[0].id;
        await cliente.query(`UPDATE categorias SET nombre = 'Renombrada' WHERE id = $1`, [id]);
        const leida = await cliente.query<{ nombre: string }>(
          'SELECT nombre FROM categorias WHERE id = $1 FOR UPDATE',
          [id],
        );
        await cliente.query('SELECT pg_advisory_xact_lock(7302, 1)');
        const borradas = await cliente.query('DELETE FROM categorias WHERE id = $1', [id]);
        return { nombre: leida.rows[0].nombre, borradas: borradas.rowCount };
      } finally {
        await cliente.query('ROLLBACK');
      }
    });

    expect(resultado).toEqual({ nombre: 'Renombrada', borradas: 1 });
  });

  it('las migraciones corren con un rol propietario de las tablas, sin superusuario y con BYPASSRLS para la fase 11', async function () {
    const resultado = await conCliente(poolPropietario(), async function (cliente) {
      const propios = await atributos(cliente);
      const { rows } = await cliente.query<{ ajenas: number; total: number }>(
        `SELECT count(*) FILTER (WHERE pg_get_userbyid(c.relowner) <> current_user)::int AS "ajenas",
                count(*)::int AS "total"
         FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'S')`,
      );
      await cliente.query('BEGIN');
      try {
        await cliente.query('CREATE TABLE prueba_migraciones (id int)');
        await cliente.query('ALTER TABLE productos ADD COLUMN prueba_migraciones int');
      } finally {
        await cliente.query('ROLLBACK');
      }
      return { propios, tablas: rows[0] };
    });

    expect(resultado.propios).toMatchObject({
      rol: rolMigraciones,
      superusuario: false,
      ignoraRls: true,
      creaRoles: false,
    });
    expect(resultado.tablas.ajenas).toBe(0);
    expect(resultado.tablas.total).toBeGreaterThan(TABLAS_APP.length);
  });
});
