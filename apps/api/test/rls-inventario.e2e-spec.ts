import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import pg, { type DatabaseError, type PoolClient } from 'pg';
import request from 'supertest';
import { AppModule } from './../src/app.module';
import {
  EMPRESA_INICIAL_ID,
  ejecutarConContexto,
  fijarSesionEnContexto,
} from './../src/comun/contexto/contexto-peticion';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { MENSAJE_SIN_CONTEXTO, PrismaService } from './../src/prisma/prisma.service';
import {
  limpiarEmpresaB,
  sembrarEmpresaB,
  type SemillaEmpresaB,
} from './aislamiento/semilla-empresa-b';
import { clientePropietario } from './propietario';

const VIOLA_POLITICA = '42501';
const TABLAS_INVENTARIO = [
  'categorias',
  'cuartos',
  'ubicaciones',
  'productos',
  'variantes',
  'producto_fotos',
  'precios',
  'movimientos_inventario',
] as const;
const TABLAS_SIN_RLS_AUN = [
  'usuarios',
  'usuario_permisos',
  'usuario_permisos_historial',
  'suscripciones_push',
];
const EXPRESION =
  "(empresa_id = (NULLIF(current_setting('app.empresa_id'::text, true), ''::text))::integer)";
const URL_FOTO = '/api/archivos/productos/rls.webp';

type Tabla = (typeof TABLAS_INVENTARIO)[number];

interface FilasDe {
  a: number;
  b: number;
}

describe('Row Level Security en las tablas de inventario (e2e)', function () {
  let app: NestExpressApplication;
  let servicio: PrismaService;
  let poolApp: pg.Pool;
  let semilla: SemillaEmpresaB;
  const filas = {} as Record<Tabla, FilasDe>;
  const conteosA = {} as Record<Tabla, number>;

  function filaNueva(tabla: Tabla, empresaId: number): { sql: string; valores: unknown[] } {
    const b = semilla;
    const columnas: Record<Tabla, [string, unknown[]]> = {
      categorias: [
        '(empresa_id, nombre, actualizado_en) VALUES ($1, $2, now())',
        ['Categoría RLS'],
      ],
      cuartos: ['(empresa_id, nombre, actualizado_en) VALUES ($1, $2, now())', ['Cuarto RLS']],
      ubicaciones: [
        '(empresa_id, cuarto, caja, actualizado_en) VALUES ($1, $2, $3, now())',
        ['Cuarto de aislamiento B', 'Caja RLS'],
      ],
      productos: [
        '(empresa_id, codigo, nombre, categoria_id, actualizado_en) VALUES ($1, $2, $3, $4, now())',
        ['RLS-1', 'Producto RLS', b.categoriaId],
      ],
      variantes: [
        '(empresa_id, producto_id, nombre, actualizado_en) VALUES ($1, $2, $3, now())',
        [b.productoId, 'Variante RLS'],
      ],
      producto_fotos: [
        '(empresa_id, producto_id, url, url_miniatura, actualizado_en) VALUES ($1, $2, $3, $3, now())',
        [b.productoId, URL_FOTO],
      ],
      precios: [
        '(empresa_id, producto_id, precio, vigente_desde, usuario_id, actualizado_en) VALUES ($1, $2, 1, now(), $3, now())',
        [b.productoId, b.usuarios.encargada.id],
      ],
      movimientos_inventario: [
        "(empresa_id, variante_id, usuario_id, tipo, cantidad, stock_resultante, actualizado_en) VALUES ($1, $2, $3, 'entrada', 1, 1, now())",
        [b.varianteId, b.usuarios.encargada.id],
      ],
    };
    const [resto, valores] = columnas[tabla];
    return { sql: `INSERT INTO "${tabla}" ${resto}`, valores: [empresaId, ...valores] };
  }

  async function enTransaccionApp<T>(
    empresaId: number | null,
    operacion: (cliente: PoolClient) => Promise<T>,
  ): Promise<T> {
    const cliente = await poolApp.connect();
    try {
      await cliente.query('BEGIN');
      if (empresaId !== null) {
        await cliente.query("SELECT set_config('app.empresa_id', $1, true)", [String(empresaId)]);
      }
      return await operacion(cliente);
    } finally {
      await cliente.query('ROLLBACK');
      cliente.release();
    }
  }

  async function errorDe(cliente: PoolClient, sql: string, valores: unknown[]) {
    await cliente.query('SAVEPOINT intento');
    try {
      await cliente.query(sql, valores);
    } catch (error) {
      await cliente.query('ROLLBACK TO SAVEPOINT intento');
      return error as DatabaseError;
    }
    await cliente.query('RELEASE SAVEPOINT intento');
    return null;
  }

  async function contar(
    cliente: PoolClient,
    tabla: Tabla,
    condicion = 'true',
    valores: unknown[] = [],
  ) {
    const { rows } = await cliente.query<{ n: number }>(
      `SELECT count(*)::int AS "n" FROM "${tabla}" WHERE ${condicion}`,
      valores,
    );
    return rows[0].n;
  }

  beforeAll(async function () {
    const modulo: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    servicio = app.get(PrismaService);
    poolApp = servicio.pool;
    const prisma = clientePropietario();
    semilla = await sembrarEmpresaB(prisma);
    const productoA = await prisma.producto.findFirstOrThrow({
      where: { empresaId: EMPRESA_INICIAL_ID },
      orderBy: { id: 'asc' },
    });
    await prisma.productoFoto.deleteMany({ where: { url: URL_FOTO } });
    for (const empresaId of [EMPRESA_INICIAL_ID, semilla.empresaId]) {
      await prisma.productoFoto.create({
        data: {
          empresaId,
          productoId: empresaId === EMPRESA_INICIAL_ID ? productoA.id : semilla.productoId,
          url: URL_FOTO,
          urlMiniatura: URL_FOTO,
        },
      });
    }
    for (const tabla of TABLAS_INVENTARIO) {
      const consulta = async function (empresaId: number) {
        const resultado = await prisma.$queryRawUnsafe<{ id: number }[]>(
          `SELECT id FROM "${tabla}" WHERE empresa_id = $1 ORDER BY id LIMIT 1`,
          empresaId,
        );
        return resultado[0].id;
      };
      filas[tabla] = {
        a: await consulta(EMPRESA_INICIAL_ID),
        b: await consulta(semilla.empresaId),
      };
      const [fila] = await prisma.$queryRawUnsafe<{ n: number }[]>(
        `SELECT count(*)::int AS "n" FROM "${tabla}" WHERE empresa_id = $1`,
        EMPRESA_INICIAL_ID,
      );
      conteosA[tabla] = fila.n;
    }
  });

  afterAll(async function () {
    await clientePropietario().productoFoto.deleteMany({ where: { url: URL_FOTO } });
    await limpiarEmpresaB(clientePropietario());
    await app.close();
  });

  it('las 8 tablas de inventario tienen RLS activo y forzado, con una política USING y WITH CHECK por empresa, y las de usuarios siguen sin RLS', async function () {
    const prisma = clientePropietario();
    const estado = await prisma.$queryRawUnsafe<
      { tabla: string; activo: boolean; forzado: boolean }[]
    >(
      `SELECT relname AS "tabla", relrowsecurity AS "activo", relforcerowsecurity AS "forzado"
       FROM pg_class WHERE relname = ANY ($1::text[]) ORDER BY relname COLLATE "C"`,
      [...TABLAS_INVENTARIO, ...TABLAS_SIN_RLS_AUN],
    );
    const politicas = await prisma.$queryRawUnsafe<
      {
        tabla: string;
        nombre: string;
        comando: string;
        roles: string[];
        usando: string;
        chequeo: string;
      }[]
    >(
      `SELECT tablename AS "tabla", policyname AS "nombre", cmd AS "comando", roles::text[] AS "roles",
              qual AS "usando", with_check AS "chequeo"
       FROM pg_policies WHERE schemaname = 'public' AND tablename = ANY ($1::text[])
       ORDER BY tablename COLLATE "C"`,
      [...TABLAS_INVENTARIO],
    );

    const protegidas = new Set<string>(TABLAS_INVENTARIO);
    for (const fila of estado) {
      const debe = protegidas.has(fila.tabla);
      expect({ tabla: fila.tabla, activo: fila.activo, forzado: fila.forzado }).toEqual({
        tabla: fila.tabla,
        activo: debe,
        forzado: debe,
      });
    }
    expect(politicas).toEqual(
      [...TABLAS_INVENTARIO].sort().map(function (tabla) {
        return {
          tabla,
          nombre: `${tabla}_empresa`,
          comando: 'ALL',
          roles: ['public'],
          usando: EXPRESION,
          chequeo: EXPRESION,
        };
      }),
    );
  });

  describe.each(TABLAS_INVENTARIO)('%s con el rol de la api', function (tabla) {
    it('con contexto A solo ve las filas de A', async function () {
      const resultado = await enTransaccionApp(EMPRESA_INICIAL_ID, async function (cliente) {
        return {
          total: await contar(cliente, tabla),
          deB: await contar(cliente, tabla, 'empresa_id = $1', [semilla.empresaId]),
          filaB: await contar(cliente, tabla, 'id = $1', [filas[tabla].b]),
        };
      });

      expect(resultado).toEqual({ total: conteosA[tabla], deB: 0, filaB: 0 });
    });

    it('con contexto A modifica sus filas, pero no actualiza ni borra filas de B', async function () {
      const resultado = await enTransaccionApp(EMPRESA_INICIAL_ID, async function (cliente) {
        const propia = await cliente.query(
          `UPDATE "${tabla}" SET actualizado_en = actualizado_en WHERE id = $1`,
          [filas[tabla].a],
        );
        const ajena = await cliente.query(
          `UPDATE "${tabla}" SET actualizado_en = now() WHERE id = $1`,
          [filas[tabla].b],
        );
        const borrada = await cliente.query(`DELETE FROM "${tabla}" WHERE id = $1`, [
          filas[tabla].b,
        ]);
        return { propia: propia.rowCount, ajena: ajena.rowCount, borrada: borrada.rowCount };
      });

      expect(resultado).toEqual({ propia: 1, ajena: 0, borrada: 0 });
    });

    it('con contexto A rechaza por WITH CHECK escribir o mover una fila a la empresa B', async function () {
      const errores = await enTransaccionApp(EMPRESA_INICIAL_ID, async function (cliente) {
        const nueva = filaNueva(tabla, semilla.empresaId);
        return {
          insertar: await errorDe(cliente, nueva.sql, nueva.valores),
          mover: await errorDe(cliente, `UPDATE "${tabla}" SET empresa_id = $1 WHERE id = $2`, [
            semilla.empresaId,
            filas[tabla].a,
          ]),
        };
      });

      expect(errores.insertar?.code).toBe(VIOLA_POLITICA);
      expect(errores.insertar?.message).toContain('row-level security');
      expect(errores.mover?.code).toBe(VIOLA_POLITICA);
    });

    it('sin contexto no lee ninguna fila ni puede insertar', async function () {
      const resultado = await enTransaccionApp(null, async function (cliente) {
        const nueva = filaNueva(tabla, EMPRESA_INICIAL_ID);
        return {
          total: await contar(cliente, tabla),
          insertar: await errorDe(cliente, nueva.sql, nueva.valores),
        };
      });

      expect(resultado.total).toBe(0);
      expect(resultado.insertar?.code).toBe(VIOLA_POLITICA);
    });
  });

  it.each(['COMMIT', 'ROLLBACK'])(
    'el contexto es local a la transacción y desaparece tras %s al reutilizar la conexión',
    async function (fin) {
      const unaConexion = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
      try {
        const cliente = await unaConexion.connect();
        const pid = (await cliente.query<{ pid: number }>('SELECT pg_backend_pid() AS "pid"'))
          .rows[0].pid;
        await cliente.query('BEGIN');
        await cliente.query("SELECT set_config('app.empresa_id', $1, true)", [
          String(EMPRESA_INICIAL_ID),
        ]);
        const dentro = await contar(cliente, 'productos');
        await cliente.query(fin);
        cliente.release();

        const reutilizada = await unaConexion.connect();
        const despues = await reutilizada.query<{ pid: number; valor: string | null; n: number }>(
          `SELECT pg_backend_pid() AS "pid", current_setting('app.empresa_id', true) AS "valor",
                  (SELECT count(*)::int FROM productos) AS "n"`,
        );
        reutilizada.release();

        expect(dentro).toBe(conteosA.productos);
        expect(despues.rows[0].pid).toBe(pid);
        expect(despues.rows[0].valor || null).toBeNull();
        expect(despues.rows[0].n).toBe(0);
      } finally {
        await unaConexion.end();
      }
    },
  );

  it('el modo estricto rechaza una operación de empresa sin contexto y con contexto RLS deja ver solo esa empresa', async function () {
    await expect(
      servicio.enEmpresa(function (tx) {
        return tx.producto.count();
      }),
    ).rejects.toThrow(MENSAJE_SIN_CONTEXTO);

    const deB = await ejecutarConContexto(function () {
      fijarSesionEnContexto(semilla.usuarios.encargada.id, semilla.empresaId);
      return servicio.enEmpresa(function (tx) {
        return tx.producto.findMany({ select: { id: true, empresaId: true } });
      });
    });

    expect(deB).toEqual([{ id: semilla.productoId, empresaId: semilla.empresaId }]);
  });

  it('el catálogo público sigue funcionando con la empresa inicial hasta la fase 13, sin productos de B', async function () {
    const respuesta = await request(app.getHttpServer()).get('/api/catalogo/productos').expect(200);
    const texto = JSON.stringify(respuesta.body);

    expect((respuesta.body as { productos: unknown[] }).productos.length).toBeGreaterThan(0);
    expect(texto).not.toContain('AISB-');
    expect(texto).not.toContain('aislamiento B');
  });
});
