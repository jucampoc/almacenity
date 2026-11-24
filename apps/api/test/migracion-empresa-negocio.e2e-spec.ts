import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { AppModule } from './../src/app.module';
import type { Transaccion } from './../src/inventario/movimientos/movimientos.repository';
import { PrismaService } from './../src/prisma/prisma.service';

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
const TABLAS_DE_RELACION = [
  'usuarios',
  'usuario_permisos',
  'usuario_permisos_historial',
  'suscripciones_push',
];
const UNICOS_GLOBALES = [
  'productos_codigo_key',
  'variantes_codigo_key',
  'categorias_nombre_minusculas_key',
  'cuartos_nombre_key',
  'ubicaciones_cuarto_caja_key',
  'pedidos_numero_key',
  'facturas_numero_key',
];
const TRIGGERS = [
  'facturas_anulacion_definitiva',
  'excepciones_pago_validar_factura',
  'excepciones_pago_eventos_inmutables',
  'reembolsos_pago_inmutables',
];

function sqlMigracion(): string {
  return readFileSync(
    join(
      __dirname,
      '..',
      'prisma',
      'migrations',
      '20261129120000_empresa_negocio',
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

describe('Migración de empresa_id en tablas de negocio (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaService;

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
    const encargada = await tx.usuario.findUniqueOrThrow({ where: { telefono: '3000000001' } });
    const repartidor = await tx.usuario.findUniqueOrThrow({ where: { telefono: '3000000003' } });
    const cliente = await tx.cliente.findFirstOrThrow({ orderBy: { id: 'asc' } });
    const variante = await tx.variante.findFirstOrThrow({ orderBy: { id: 'asc' } });
    const ahora = new Date();

    await tx.productoFoto.create({
      data: {
        productoId: variante.productoId,
        url: '/api/archivos/productos/prueba.webp',
        urlMiniatura: '/api/archivos/productos/prueba-miniatura.webp',
      },
    });
    await tx.movimientoInventario.create({
      data: {
        varianteId: variante.id,
        usuarioId: encargada.id,
        tipo: 'entrada',
        cantidad: 1,
        stockResultante: variante.stockActual + 1,
      },
    });
    const pedido = await tx.pedido.create({
      data: {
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
        facturaId: factura.id,
        numero: 1,
        fecha: ahora,
        vencimiento: new Date(ahora.getTime() + 86400000),
        monto: '10000',
      },
    });
    const cuadre = await tx.cuadreEfectivo.create({
      data: {
        distribuidorId: repartidor.id,
        recibidoPorId: encargada.id,
        montoEsperado: '10000',
        montoEntregado: '10000',
        diferencia: '0',
      },
    });
    const pago = await tx.pago.create({
      data: {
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
      data: { pedidoDetalleId: pedido.detalles[0].id, cantidad: 1, motivo: 'Llegó dañado' },
    });
    await tx.devolucionFoto.create({
      data: { devolucionId: devolucion.id, url: '/api/archivos/devoluciones/prueba.webp' },
    });
  }

  beforeAll(async function () {
    const modulo: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    await app.init();
    prisma = app.get(PrismaService);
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

  it('las 20 tablas de negocio tienen empresa_id obligatorio con valor 1 por defecto, índice y llave hacia empresas; las de relación no', async function () {
    const columnas = await prisma.$queryRawUnsafe<
      { tabla: string; nula: string; omision: string | null; tipo: string }[]
    >(
      `SELECT "table_name" AS "tabla", "is_nullable" AS "nula", "column_default" AS "omision", "data_type" AS "tipo"
       FROM information_schema.columns
       WHERE "table_schema" = 'public' AND "column_name" = 'empresa_id'
       ORDER BY "table_name"`,
    );
    const llaves = await prisma.$queryRawUnsafe<
      { tabla: string; borrado: string; actualizacion: string }[]
    >(
      `SELECT c.conrelid::regclass::text AS "tabla", c.confdeltype::text AS "borrado", c.confupdtype::text AS "actualizacion"
       FROM pg_constraint c
       JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
       WHERE c.contype = 'f' AND c.confrelid = 'empresas'::regclass AND a.attname = 'empresa_id'
         AND array_length(c.conkey, 1) = 1
       ORDER BY 1`,
    );
    const indices = await prisma.$queryRawUnsafe<{ indice: string }[]>(
      `SELECT "indexname" AS "indice" FROM pg_indexes WHERE "schemaname" = 'public' AND "indexname" LIKE '%\\_empresa\\_id\\_idx' ORDER BY 1`,
    );

    const ordenadas = [...TABLAS_NEGOCIO].sort();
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
    for (const tabla of TABLAS_DE_RELACION) {
      expect(
        columnas.some(function (columna) {
          return columna.tabla === tabla;
        }),
      ).toBe(false);
    }
  });

  it('conserva la unicidad global y los triggers existentes', async function () {
    const unicos = await prisma.$queryRawUnsafe<{ indice: string; definicion: string }[]>(
      `SELECT "indexname" AS "indice", "indexdef" AS "definicion" FROM pg_indexes
       WHERE "schemaname" = 'public' AND "indexname" = ANY ($1::text[]) ORDER BY 1`,
      UNICOS_GLOBALES,
    );
    const triggers = await prisma.$queryRawUnsafe<{ nombre: string; habilitado: string }[]>(
      `SELECT "tgname" AS "nombre", "tgenabled"::text AS "habilitado" FROM pg_trigger
       WHERE NOT "tgisinternal" AND "tgname" = ANY ($1::text[]) ORDER BY 1`,
      TRIGGERS,
    );

    expect(unicos).toHaveLength(UNICOS_GLOBALES.length);
    for (const unico of unicos) {
      expect(unico.definicion).toMatch(/^CREATE UNIQUE INDEX/);
      expect(unico.definicion).not.toContain('empresa_id');
    }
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
        await tx.$executeRawUnsafe(`ALTER TABLE "${tabla}" DROP COLUMN "empresa_id"`);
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
