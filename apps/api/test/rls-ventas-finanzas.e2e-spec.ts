import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import pg, { type DatabaseError, type PoolClient } from 'pg';
import { AppModule } from './../src/app.module';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { PrismaService } from './../src/prisma/prisma.service';
import {
  borrarExcepcionesDeFacturas,
  limpiarEmpresaB,
  sembrarEmpresaB,
  type SemillaEmpresaB,
} from './aislamiento/semilla-empresa-b';
import { type Cadena, crearCadena, insertar } from './aislamiento/sql-revertido';
import { clientePropietario, poolPropietario, usuarioDeEmpresaInicial } from './propietario';

const VIOLA_POLITICA = '42501';
const VIOLA_CHEQUEO = '23514';
const TABLAS = [
  'clientes',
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
] as const;
const INMUTABLES = new Set<string>(['excepciones_pago_eventos', 'reembolsos_pago']);
const TABLAS_SIN_RLS = ['usuarios', 'usuario_permisos_historial', 'suscripciones_push'];
const EXPRESION =
  "(empresa_id = (NULLIF(current_setting('app.empresa_id'::text, true), ''::text))::integer)";

type Tabla = (typeof TABLAS)[number];

interface Fixture {
  cadena: Cadena;
  cuota: number;
  reembolso: number;
  foto: number;
  usuarioId: number;
}

function filaDe(fixture: Fixture, tabla: Tabla): number {
  const c = fixture.cadena;
  const ids: Record<Tabla, number> = {
    clientes: c.cliente.id,
    pedidos: c.pedido.id,
    pedido_detalles: c.detalle.id,
    facturas: c.factura.id,
    factura_cuotas: fixture.cuota,
    pagos: c.pago.id,
    cuadres_efectivo: c.cuadre.id,
    excepciones_pago: c.excepcion.id,
    excepciones_pago_eventos: c.evento.id,
    reembolsos_pago: fixture.reembolso,
    devoluciones: c.devolucion.id,
    devolucion_fotos: fixture.foto,
  };
  return ids[tabla];
}

function filaNueva(
  tabla: Tabla,
  empresaId: number,
  padres: Fixture,
): { sql: string; valores: unknown[] } {
  const c = padres.cadena;
  const u = padres.usuarioId;
  const definiciones: Record<Tabla, [string, unknown[]]> = {
    clientes: [
      '(empresa_id, nombre, telefono, direccion)',
      ['Cliente RLS', '3000000777', 'Calle RLS'],
    ],
    pedidos: ['(empresa_id, numero, cliente_id, creado_por)', [999001, c.cliente.id, u]],
    pedido_detalles: [
      '(empresa_id, pedido_id, variante_id, cantidad, precio_unitario, costo_unitario)',
      [c.pedidoLibre.id, c.variante.id, 1, 1, 1],
    ],
    facturas: [
      '(empresa_id, numero, pedido_id, forma_pago, total, saldo)',
      [999001, c.pedidoLibre.id, 'contado', 1, 1],
    ],
    factura_cuotas: [
      "(empresa_id, factura_id, numero, fecha, vencimiento, monto) VALUES ($1, $2, 9, now(), now() + interval '1 day', 1)",
      [c.factura.id],
    ],
    pagos: [
      '(empresa_id, factura_id, monto, medio, recibido_por)',
      [c.factura.id, 1, 'efectivo', u],
    ],
    cuadres_efectivo: [
      '(empresa_id, distribuidor_id, recibido_por, monto_esperado, monto_entregado, diferencia)',
      [u, u, 1, 1, 0],
    ],
    excepciones_pago: [
      "(empresa_id, pago_id, factura_id, custodia, abierta_en, abierta_por) VALUES ($1, $2, $3, 'banco', now(), $4)",
      [c.pagoLibre.id, c.factura.id, u],
    ],
    excepciones_pago_eventos: [
      "(empresa_id, excepcion_id, tipo, fecha_hecho) VALUES ($1, $2, 'abierta', now())",
      [c.excepcion.id],
    ],
    reembolsos_pago: [
      "(empresa_id, pago_id, excepcion_id, evento_id, monto, medio_salida, entregado_por, registrado_por, fecha_devolucion) VALUES ($1, $2, $3, $4, 1, 'efectivo', $5, $5, now())",
      [c.pago.id, c.excepcion.id, c.evento.id, u],
    ],
    devoluciones: ['(empresa_id, pedido_detalle_id, cantidad, motivo)', [c.detalle.id, 1, 'RLS']],
    devolucion_fotos: [
      '(empresa_id, devolucion_id, url)',
      [c.devolucion.id, '/api/archivos/rls.webp'],
    ],
  };
  const [columnas, valores] = definiciones[tabla];
  const todos = [empresaId, ...valores];
  const sentencia = columnas.includes('VALUES')
    ? columnas.replace(') VALUES (', ', actualizado_en) VALUES (').replace(/\)$/, ', now())')
    : `${columnas.replace(/\)$/, ', actualizado_en)')} VALUES (${todos
        .map(function (_valor, indice) {
          return `$${indice + 1}`;
        })
        .join(', ')}, now())`;
  return { sql: `INSERT INTO "${tabla}" ${sentencia}`, valores: todos };
}

describe('Row Level Security en las tablas de ventas y finanzas (e2e)', function () {
  let app: NestExpressApplication;
  let poolApp: pg.Pool;
  let semilla: SemillaEmpresaB;
  let a: Fixture;
  let b: Fixture;
  const conteosA = {} as Record<Tabla, number>;

  async function crearFixture(empresaId: number, usuarioId: number, sufijo: string) {
    const cliente = await poolPropietario().connect();
    try {
      await cliente.query('BEGIN');
      const cadena = await crearCadena(cliente, empresaId, usuarioId, sufijo);
      const cuota = await insertar(cliente, 'factura_cuotas', {
        empresa_id: empresaId,
        factura_id: cadena.factura.id,
        numero: 1,
        fecha: new Date(),
        vencimiento: new Date(Date.now() + 86400000),
        monto: 10000,
      });
      const reembolso = await insertar(cliente, 'reembolsos_pago', {
        empresa_id: empresaId,
        pago_id: cadena.pago.id,
        excepcion_id: cadena.excepcion.id,
        evento_id: cadena.evento.id,
        monto: 5000,
        medio_salida: 'efectivo',
        entregado_por: usuarioId,
        registrado_por: usuarioId,
        fecha_devolucion: new Date(),
      });
      const foto = await insertar(cliente, 'devolucion_fotos', {
        empresa_id: empresaId,
        devolucion_id: cadena.devolucion.id,
        url: `/api/archivos/devoluciones/rls-${sufijo}.webp`,
      });
      await cliente.query('COMMIT');
      return { cadena, cuota: cuota.id, reembolso: reembolso.id, foto: foto.id, usuarioId };
    } catch (error) {
      await cliente.query('ROLLBACK');
      throw error;
    } finally {
      cliente.release();
    }
  }

  async function borrarFixtureA(fixture: Fixture): Promise<void> {
    const c = fixture.cadena;
    await clientePropietario().$transaction(async function (tx) {
      await borrarExcepcionesDeFacturas(tx, [c.factura.id]);
      await tx.devolucionFoto.deleteMany({ where: { devolucionId: c.devolucion.id } });
      await tx.devolucion.deleteMany({ where: { id: c.devolucion.id } });
      await tx.pago.deleteMany({ where: { facturaId: c.factura.id } });
      await tx.cuadreEfectivo.deleteMany({ where: { id: c.cuadre.id } });
      await tx.facturaCuota.deleteMany({ where: { facturaId: c.factura.id } });
      await tx.factura.deleteMany({ where: { id: c.factura.id } });
      await tx.pedidoDetalle.deleteMany({
        where: { pedidoId: { in: [c.pedido.id, c.pedidoLibre.id] } },
      });
      await tx.pedido.deleteMany({ where: { id: { in: [c.pedido.id, c.pedidoLibre.id] } } });
      await tx.cliente.deleteMany({ where: { id: c.cliente.id } });
      await tx.variante.deleteMany({ where: { id: c.variante.id } });
      await tx.producto.deleteMany({ where: { id: c.producto.id } });
      await tx.ubicacion.deleteMany({ where: { id: c.ubicacion.id } });
      await tx.cuarto.deleteMany({ where: { id: c.cuarto.id } });
      await tx.categoria.deleteMany({ where: { id: c.categoria.id } });
    });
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

  async function errorDe(cliente: PoolClient, sql: string, valores: unknown[] = []) {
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
    tabla: string,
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
    await app.init();
    poolApp = app.get(PrismaService).pool;
    const prisma = clientePropietario();
    semilla = await sembrarEmpresaB(prisma);
    const encargadaA = await prisma.usuario.findUniqueOrThrow({
      where: usuarioDeEmpresaInicial('3000000001'),
    });
    a = await crearFixture(EMPRESA_INICIAL_ID, encargadaA.id, `RLS-A-${randomUUID().slice(0, 8)}`);
    b = await crearFixture(semilla.empresaId, semilla.usuarios.encargada.id, 'RLS-B');
    for (const tabla of TABLAS) {
      const [fila] = await prisma.$queryRawUnsafe<{ n: number }[]>(
        `SELECT count(*)::int AS "n" FROM "${tabla}" WHERE empresa_id = $1`,
        EMPRESA_INICIAL_ID,
      );
      conteosA[tabla] = fila.n;
    }
  });

  afterAll(async function () {
    await borrarFixtureA(a);
    await limpiarEmpresaB(clientePropietario());
    await app.close();
  });

  it('las 12 tablas de ventas y finanzas tienen RLS activo y forzado con su política; las de usuarios siguen sin RLS', async function () {
    const prisma = clientePropietario();
    const estado = await prisma.$queryRawUnsafe<
      { tabla: string; activo: boolean; forzado: boolean }[]
    >(
      `SELECT relname AS "tabla", relrowsecurity AS "activo", relforcerowsecurity AS "forzado"
       FROM pg_class WHERE relname = ANY ($1::text[]) ORDER BY relname COLLATE "C"`,
      [[...TABLAS, ...TABLAS_SIN_RLS]],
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
      [[...TABLAS, ...TABLAS_SIN_RLS]],
    );

    const protegidas = new Set<string>(TABLAS);
    expect(estado).toEqual(
      [...TABLAS, ...TABLAS_SIN_RLS]
        .sort(function (x, y) {
          return x < y ? -1 : 1;
        })
        .map(function (tabla) {
          const debe = protegidas.has(tabla);
          return { tabla, activo: debe, forzado: debe };
        }),
    );
    expect(politicas).toEqual(
      [...TABLAS]
        .sort(function (x, y) {
          return x < y ? -1 : 1;
        })
        .map(function (tabla) {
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

  describe.each(TABLAS)('%s con el rol de la api', function (tabla) {
    it('con contexto A solo ve las filas de A', async function () {
      const resultado = await enTransaccionApp(EMPRESA_INICIAL_ID, async function (cliente) {
        return {
          total: await contar(cliente, tabla),
          deB: await contar(cliente, tabla, 'empresa_id = $1', [semilla.empresaId]),
          filaA: await contar(cliente, tabla, 'id = $1', [filaDe(a, tabla)]),
          filaB: await contar(cliente, tabla, 'id = $1', [filaDe(b, tabla)]),
        };
      });

      expect(resultado).toEqual({ total: conteosA[tabla], deB: 0, filaA: 1, filaB: 0 });
    });

    it('con contexto A no actualiza ni borra filas de B; las propias se modifican salvo las inmutables', async function () {
      const resultado = await enTransaccionApp(EMPRESA_INICIAL_ID, async function (cliente) {
        const ajena = await cliente.query(
          `UPDATE "${tabla}" SET actualizado_en = now() WHERE id = $1`,
          [filaDe(b, tabla)],
        );
        const borrada = await cliente.query(`DELETE FROM "${tabla}" WHERE id = $1`, [
          filaDe(b, tabla),
        ]);
        const propia = await errorDe(
          cliente,
          `UPDATE "${tabla}" SET actualizado_en = actualizado_en WHERE id = $1`,
          [filaDe(a, tabla)],
        );
        return { ajena: ajena.rowCount, borrada: borrada.rowCount, propia };
      });

      expect(resultado.ajena).toBe(0);
      expect(resultado.borrada).toBe(0);
      if (INMUTABLES.has(tabla)) {
        expect(resultado.propia?.message).toBe(`${tabla}_inmutable`);
      } else {
        expect(resultado.propia).toBeNull();
      }
    });

    it('con contexto A rechaza escribir o mover una fila a la empresa B', async function () {
      const errores = await enTransaccionApp(EMPRESA_INICIAL_ID, async function (cliente) {
        const nueva = filaNueva(tabla, semilla.empresaId, tabla === 'excepciones_pago' ? a : b);
        return {
          insertar: await errorDe(cliente, nueva.sql, nueva.valores),
          mover: await errorDe(cliente, `UPDATE "${tabla}" SET empresa_id = $1 WHERE id = $2`, [
            semilla.empresaId,
            filaDe(a, tabla),
          ]),
        };
      });

      expect(errores.insertar?.code).toBe(VIOLA_POLITICA);
      expect(errores.insertar?.message).toContain('row-level security');
      if (INMUTABLES.has(tabla)) {
        expect(errores.mover?.message).toBe(`${tabla}_inmutable`);
      } else {
        expect(errores.mover?.code).toBe(VIOLA_POLITICA);
      }
    });

    it('sin contexto no lee ninguna fila ni puede insertar', async function () {
      const resultado = await enTransaccionApp(null, async function (cliente) {
        const nueva = filaNueva(tabla, EMPRESA_INICIAL_ID, a);
        return {
          total: await contar(cliente, tabla),
          insertar: await errorDe(cliente, nueva.sql, nueva.valores),
        };
      });

      expect(resultado.total).toBe(0);
      if (tabla === 'excepciones_pago') {
        expect(resultado.insertar?.code).toBe(VIOLA_CHEQUEO);
        expect(resultado.insertar?.message).toBe('excepciones_pago_factura_no_anulada');
      } else {
        expect(resultado.insertar?.code).toBe(VIOLA_POLITICA);
      }
    });
  });

  it('el trigger de anulación definitiva sigue rechazando reactivar una factura anulada propia y no ve la de B', async function () {
    const resultado = await enTransaccionApp(EMPRESA_INICIAL_ID, async function (cliente) {
      const propia = await errorDe(
        cliente,
        "UPDATE facturas SET estado = 'pendiente' WHERE id = $1",
        [a.cadena.factura.id],
      );
      const ajena = await cliente.query("UPDATE facturas SET estado = 'pendiente' WHERE id = $1", [
        b.cadena.factura.id,
      ]);
      return { propia, ajena: ajena.rowCount };
    });

    expect(resultado.propia?.code).toBe(VIOLA_CHEQUEO);
    expect(resultado.propia?.message).toBe('facturas_anulacion_definitiva');
    expect(resultado.ajena).toBe(0);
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
        const dentro = await contar(cliente, 'pedidos');
        await cliente.query(fin);
        cliente.release();

        const reutilizada = await unaConexion.connect();
        const despues = await reutilizada.query<{ pid: number; valor: string | null; n: number }>(
          `SELECT pg_backend_pid() AS "pid", current_setting('app.empresa_id', true) AS "valor",
                  (SELECT count(*)::int FROM pedidos) AS "n"`,
        );
        reutilizada.release();

        expect(dentro).toBe(conteosA.pedidos);
        expect(despues.rows[0].pid).toBe(pid);
        expect(despues.rows[0].valor || null).toBeNull();
        expect(despues.rows[0].n).toBe(0);
      } finally {
        await unaConexion.end();
      }
    },
  );
});
