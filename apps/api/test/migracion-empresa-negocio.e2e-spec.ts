import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { AppModule } from './../src/app.module';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import type { Transaccion } from './../src/inventario/movimientos/movimientos.repository';
import type { PrismaClient } from './../src/generated/prisma/client';
import { clientePropietario, usuarioDeEmpresaInicial } from './propietario';
import { numeroPedidoNuevo } from './numeracion-prueba';
import {
  enTransaccionSqlRevertida,
  insertar,
  intentar,
  siguienteNumeroEn,
  type Fila,
} from './aislamiento/sql-revertido';

const TABLAS_NEGOCIO = [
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
const SIN_OMISION_POR_MIGRACION: Record<string, string[]> = {
  '20261213120000_categorias_ubicaciones_sin_omision': ['categorias', 'cuartos', 'ubicaciones'],
  '20261214120000_productos_variantes_fotos_sin_omision': [
    'productos',
    'variantes',
    'producto_fotos',
  ],
  '20261215120000_precios_movimientos_sin_omision': ['precios', 'movimientos_inventario'],
  '20261216120000_clientes_sin_omision': ['clientes'],
  '20261217120000_pedidos_detalles_sin_omision': ['pedidos', 'pedido_detalles'],
  '20261218120000_facturas_cuotas_sin_omision': ['facturas', 'factura_cuotas'],
  '20261219120000_pagos_cuadres_sin_omision': ['pagos', 'cuadres_efectivo'],
  '20261220120000_excepciones_reembolsos_sin_omision': [
    'excepciones_pago',
    'excepciones_pago_eventos',
    'reembolsos_pago',
  ],
  '20261221120000_devoluciones_sin_omision': ['devoluciones', 'devolucion_fotos'],
};
const TABLAS_SIN_OMISION = Object.values(SIN_OMISION_POR_MIGRACION).flat();
const VIOLACION_NOT_NULL = '23502';
const TRIGGERS = [
  'facturas_anulacion_definitiva',
  'excepciones_pago_validar_factura',
  'excepciones_pago_eventos_inmutables',
  'reembolsos_pago_inmutables',
];

function sqlMigracion(nombre = '20261129120000_empresa_negocio'): string {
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

class Revertir extends Error {}

describe('Migración de empresa_id en tablas de negocio (e2e)', function () {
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
    for (const tabla of TABLAS_NEGOCIO) {
      const [fila] = await tx.$queryRawUnsafe<{ filas: number; huella: string }[]>(
        `SELECT count(*)::int AS "filas",
                md5(coalesce(string_agg((to_jsonb(t) - 'empresa_id')::text, '|' ORDER BY t."id"), '')) AS "huella"
         FROM "${tabla}" t`,
      );
      resultado[tabla] = fila;
    }
    return resultado;
  }

  async function filasFueraDeLaEmpresaInicial(tx: Transaccion): Promise<Record<string, number>> {
    const resultado: Record<string, number> = {};
    for (const tabla of TABLAS_NEGOCIO) {
      const [fila] = await tx.$queryRawUnsafe<{ n: number }[]>(
        `SELECT count(*)::int AS "n" FROM "${tabla}" WHERE "empresa_id" IS DISTINCT FROM 1`,
      );
      resultado[tabla] = fila.n;
    }
    return resultado;
  }

  async function sembrarTablasSinDatos(tx: Transaccion) {
    const encargada = await tx.usuario.findUniqueOrThrow({
      where: usuarioDeEmpresaInicial('3000000001'),
    });
    const repartidor = await tx.usuario.findUniqueOrThrow({
      where: usuarioDeEmpresaInicial('3000000003'),
    });
    const cliente = await tx.cliente.findFirstOrThrow({ orderBy: { id: 'asc' } });
    const variante = await tx.variante.findFirstOrThrow({ orderBy: { id: 'asc' } });
    const ahora = new Date();

    await tx.productoFoto.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        productoId: variante.productoId,
        url: '/api/archivos/productos/prueba.webp',
        urlMiniatura: '/api/archivos/productos/prueba-miniatura.webp',
      },
    });
    await tx.movimientoInventario.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        varianteId: variante.id,
        usuarioId: encargada.id,
        tipo: 'entrada',
        cantidad: 1,
        stockResultante: variante.stockActual + 1,
      },
    });
    const pedido = await tx.pedido.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        numero: await numeroPedidoNuevo(tx),
        clienteId: cliente.id,
        creadoPorId: encargada.id,
        distribuidorId: repartidor.id,
        estado: 'entregado',
        total: '10000',
        fechaEntrega: ahora,
        detalles: {
          create: [
            {
              varianteId: variante.id,
              cantidad: 1,
              precioUnitario: '10000',
              costoUnitario: '5000',
            },
          ],
        },
      },
      include: { detalles: true },
    });
    const maximo = await tx.factura.aggregate({ _max: { numero: true } });
    const factura = await tx.factura.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        numero: (maximo._max.numero ?? 0) + 1,
        pedidoId: pedido.id,
        formaPago: 'contado',
        total: '10000',
        saldo: '10000',
        estado: 'anulada',
      },
    });
    await tx.facturaCuota.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        facturaId: factura.id,
        numero: 1,
        fecha: ahora,
        vencimiento: new Date(ahora.getTime() + 86400000),
        monto: '10000',
      },
    });
    const cuadre = await tx.cuadreEfectivo.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        distribuidorId: repartidor.id,
        recibidoPorId: encargada.id,
        montoEsperado: '10000',
        montoEntregado: '10000',
        diferencia: '0',
      },
    });
    const pago = await tx.pago.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        facturaId: factura.id,
        monto: '10000',
        medio: 'efectivo',
        recibidoPorId: repartidor.id,
        confirmado: true,
        confirmadoPorId: repartidor.id,
        cuadreId: cuadre.id,
      },
    });
    const excepcion = await tx.excepcionPago.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        pagoId: pago.id,
        facturaId: factura.id,
        custodia: 'persona',
        custodioId: encargada.id,
        abiertaEn: ahora,
        abiertaPorId: encargada.id,
      },
    });
    const evento = await tx.excepcionPagoEvento.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        excepcionId: excepcion.id,
        tipo: 'devuelta',
        registradoPorId: encargada.id,
        entregadoPorId: encargada.id,
        nota: 'Devuelto al cliente',
        fechaHecho: ahora,
        claveIdempotencia: randomUUID(),
      },
    });
    await tx.reembolsoPago.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        pagoId: pago.id,
        excepcionId: excepcion.id,
        eventoId: evento.id,
        monto: '10000',
        medioSalida: 'efectivo',
        entregadoPorId: encargada.id,
        registradoPorId: encargada.id,
        fechaDevolucion: ahora,
      },
    });
    const devolucion = await tx.devolucion.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        pedidoDetalleId: pedido.detalles[0].id,
        cantidad: 1,
        motivo: 'Llegó dañado',
      },
    });
    await tx.devolucionFoto.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        devolucionId: devolucion.id,
        url: '/api/archivos/devoluciones/prueba.webp',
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
    expect(instrucciones).toHaveLength(TABLAS_NEGOCIO.length * 3);
    for (const tabla of TABLAS_NEGOCIO) {
      expect(instrucciones).toEqual(
        expect.arrayContaining([
          `ALTER TABLE "${tabla}" ADD COLUMN     "empresa_id" INTEGER NOT NULL DEFAULT 1`,
          `CREATE INDEX "${tabla}_empresa_id_idx" ON "${tabla}"("empresa_id")`,
        ]),
      );
    }
  });

  it('las migraciones de la fase 14 retiran el valor por defecto de las 20 tablas de negocio, cada una una sola vez', function () {
    expect([...TABLAS_SIN_OMISION].sort()).toEqual([...TABLAS_NEGOCIO].sort());
  });

  it.each(Object.entries(SIN_OMISION_POR_MIGRACION))(
    'la migración %s de la fase 14 solo retira el valor por defecto de empresa_id en sus tablas',
    function (migracion, tablas) {
      expect(sentencias(sqlMigracion(migracion))).toEqual(
        tablas.map(function (tabla) {
          return `ALTER TABLE "${tabla}" ALTER COLUMN "empresa_id" DROP DEFAULT`;
        }),
      );
    },
  );

  it('sin valor por defecto, insertar sin empresa_id falla por NOT NULL y con empresa_id funciona', async function () {
    await enTransaccionSqlRevertida(async function (cliente) {
      const sufijo = randomUUID();
      const creadas: Record<string, Fila> = {};
      const {
        rows: [usuario],
      } = await cliente.query<{ id: number }>(
        'SELECT "id" FROM "usuarios" WHERE "empresa_id" = $1 ORDER BY "id" LIMIT 1',
        [EMPRESA_INICIAL_ID],
      );
      const numeroPedido = await siguienteNumeroEn(cliente, 'pedidos', EMPRESA_INICIAL_ID);
      const numeroFactura = await siguienteNumeroEn(cliente, 'facturas', EMPRESA_INICIAL_ID);
      const casos: { tabla: string; datos: () => Record<string, unknown> }[] = [
        {
          tabla: 'clientes',
          datos: function () {
            return {
              nombre: `Cliente sin omisión ${sufijo}`,
              telefono: '3990099001',
              direccion: 'Calle sin omisión',
            };
          },
        },
        {
          tabla: 'cuartos',
          datos: function () {
            return { nombre: `Cuarto sin omisión ${sufijo}` };
          },
        },
        {
          tabla: 'categorias',
          datos: function () {
            return { nombre: `Categoría sin omisión ${sufijo}` };
          },
        },
        {
          tabla: 'ubicaciones',
          datos: function () {
            return { cuarto: creadas.cuartos.nombre, caja: 'Caja sin omisión' };
          },
        },
        {
          tabla: 'productos',
          datos: function () {
            return {
              codigo: `SIN-OMISION-${sufijo}`,
              nombre: 'Producto sin omisión',
              categoria_id: creadas.categorias.id,
            };
          },
        },
        {
          tabla: 'variantes',
          datos: function () {
            return { producto_id: creadas.productos.id, nombre: 'Única' };
          },
        },
        {
          tabla: 'producto_fotos',
          datos: function () {
            return {
              producto_id: creadas.productos.id,
              url: `/api/archivos/sin-omision-${sufijo}.webp`,
              url_miniatura: `/api/archivos/sin-omision-${sufijo}-miniatura.webp`,
            };
          },
        },
        {
          tabla: 'precios',
          datos: function () {
            return {
              producto_id: creadas.productos.id,
              precio: 9900,
              vigente_desde: new Date(),
              usuario_id: usuario.id,
            };
          },
        },
        {
          tabla: 'movimientos_inventario',
          datos: function () {
            return {
              variante_id: creadas.variantes.id,
              usuario_id: usuario.id,
              tipo: 'entrada',
              cantidad: 1,
              stock_resultante: 1,
            };
          },
        },
        {
          tabla: 'pedidos',
          datos: function () {
            return {
              numero: numeroPedido,
              cliente_id: creadas.clientes.id,
              creado_por: usuario.id,
            };
          },
        },
        {
          tabla: 'pedido_detalles',
          datos: function () {
            return {
              pedido_id: creadas.pedidos.id,
              variante_id: creadas.variantes.id,
              cantidad: 1,
              precio_unitario: 9900,
              costo_unitario: 5000,
            };
          },
        },
        {
          tabla: 'facturas',
          datos: function () {
            return {
              numero: numeroFactura,
              pedido_id: creadas.pedidos.id,
              forma_pago: 'contado',
              total: 9900,
              saldo: 9900,
              estado: 'anulada',
            };
          },
        },
        {
          tabla: 'factura_cuotas',
          datos: function () {
            return {
              factura_id: creadas.facturas.id,
              numero: 1,
              fecha: new Date('2030-02-01T05:00:00.000Z'),
              vencimiento: new Date('2030-02-02T04:59:59.999Z'),
              monto: 9900,
            };
          },
        },
        {
          tabla: 'cuadres_efectivo',
          datos: function () {
            return {
              distribuidor_id: usuario.id,
              recibido_por: usuario.id,
              monto_esperado: 5000,
              monto_entregado: 5000,
              diferencia: 0,
            };
          },
        },
        {
          tabla: 'pagos',
          datos: function () {
            return {
              factura_id: creadas.facturas.id,
              monto: 5000,
              medio: 'efectivo',
              recibido_por: usuario.id,
              cuadre_id: creadas.cuadres_efectivo.id,
            };
          },
        },
        {
          tabla: 'excepciones_pago',
          datos: function () {
            return {
              pago_id: creadas.pagos.id,
              factura_id: creadas.facturas.id,
              custodia: 'banco',
              abierta_en: new Date(),
              abierta_por: usuario.id,
            };
          },
        },
        {
          tabla: 'excepciones_pago_eventos',
          datos: function () {
            return {
              excepcion_id: creadas.excepciones_pago.id,
              tipo: 'abierta',
              registrado_por: usuario.id,
              custodia_resultante: 'banco',
              fecha_hecho: new Date(),
            };
          },
        },
        {
          tabla: 'reembolsos_pago',
          datos: function () {
            return {
              pago_id: creadas.pagos.id,
              excepcion_id: creadas.excepciones_pago.id,
              evento_id: creadas.excepciones_pago_eventos.id,
              monto: 5000,
              medio_salida: 'efectivo',
              entregado_por: usuario.id,
              registrado_por: usuario.id,
              fecha_devolucion: new Date(),
            };
          },
        },
        {
          tabla: 'devoluciones',
          datos: function () {
            return {
              pedido_detalle_id: creadas.pedido_detalles.id,
              cantidad: 1,
              motivo: 'Devolución sin omisión',
            };
          },
        },
        {
          tabla: 'devolucion_fotos',
          datos: function () {
            return {
              devolucion_id: creadas.devoluciones.id,
              url: `/api/archivos/devolucion-sin-omision-${sufijo}.webp`,
            };
          },
        },
      ];
      expect(
        casos
          .map(function (caso) {
            return caso.tabla;
          })
          .sort(),
      ).toEqual([...TABLAS_SIN_OMISION].sort());

      for (const caso of casos) {
        const error = await intentar(cliente, function () {
          return insertar(cliente, caso.tabla, caso.datos());
        });
        expect({ tabla: caso.tabla, codigo: error?.code, columna: error?.column }).toEqual({
          tabla: caso.tabla,
          codigo: VIOLACION_NOT_NULL,
          columna: 'empresa_id',
        });
        creadas[caso.tabla] = await insertar(cliente, caso.tabla, {
          empresa_id: EMPRESA_INICIAL_ID,
          ...caso.datos(),
        });
        expect(creadas[caso.tabla].empresa_id).toBe(EMPRESA_INICIAL_ID);
      }
    });
  });

  it('las 20 tablas de negocio tienen empresa_id obligatorio, índice y llave hacia empresas; ninguna conserva valor por defecto', async function () {
    const columnas = await prisma.$queryRawUnsafe<
      { tabla: string; nula: string; omision: string | null; tipo: string }[]
    >(
      `SELECT "table_name" AS "tabla", "is_nullable" AS "nula", "column_default" AS "omision", "data_type" AS "tipo"
       FROM information_schema.columns
       WHERE "table_schema" = 'public' AND "column_name" = 'empresa_id' AND "table_name" = ANY ($1::text[])`,
      TABLAS_NEGOCIO,
    );
    const llaves = await prisma.$queryRawUnsafe<
      { tabla: string; borrado: string; actualizacion: string }[]
    >(
      `SELECT c.conrelid::regclass::text AS "tabla", c.confdeltype::text AS "borrado", c.confupdtype::text AS "actualizacion"
       FROM pg_constraint c
       JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
       WHERE c.contype = 'f' AND c.confrelid = 'empresas'::regclass AND a.attname = 'empresa_id'
         AND array_length(c.conkey, 1) = 1 AND c.conrelid::regclass::text = ANY ($1::text[])`,
      TABLAS_NEGOCIO,
    );
    const indices = await prisma.$queryRawUnsafe<{ indice: string }[]>(
      `SELECT "indexname" AS "indice" FROM pg_indexes WHERE "schemaname" = 'public' AND "indexname" = ANY ($1::text[])`,
      TABLAS_NEGOCIO.map(function (tabla) {
        return `${tabla}_empresa_id_idx`;
      }),
    );

    const ordenadas = [...TABLAS_NEGOCIO].sort();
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
    expect(
      indices
        .map(function (fila) {
          return fila.indice;
        })
        .sort(),
    ).toEqual(
      ordenadas.map(function (tabla) {
        return `${tabla}_empresa_id_idx`;
      }),
    );
  });

  it('conserva los triggers existentes', async function () {
    const triggers = await prisma.$queryRawUnsafe<{ nombre: string; habilitado: string }[]>(
      `SELECT "tgname" AS "nombre", "tgenabled"::text AS "habilitado" FROM pg_trigger
       WHERE NOT "tgisinternal" AND "tgname" = ANY ($1::text[]) ORDER BY 1`,
      TRIGGERS,
    );

    expect(triggers).toEqual(
      [...TRIGGERS].sort().map(function (nombre) {
        return { nombre, habilitado: 'O' };
      }),
    );
  });

  it('al aplicarse sobre filas existentes las asocia a la empresa inicial sin cambiar sus datos, también en tablas inmutables', async function () {
    await enTransaccionRevertida(async function (tx) {
      await sembrarTablasSinDatos(tx);
      for (const tabla of TABLAS_NEGOCIO) {
        await tx.$executeRawUnsafe(`ALTER TABLE "${tabla}" DROP COLUMN "empresa_id" CASCADE`);
      }
      const antes = await huellas(tx);
      for (const tabla of TABLAS_NEGOCIO) {
        expect(antes[tabla].filas).toBeGreaterThan(0);
      }

      for (const sentencia of sentencias(sqlMigracion())) {
        await tx.$executeRawUnsafe(sentencia);
      }

      expect(await huellas(tx)).toEqual(antes);
      expect(Object.values(await filasFueraDeLaEmpresaInicial(tx))).toEqual(
        TABLAS_NEGOCIO.map(function () {
          return 0;
        }),
      );
    });
  });
});
