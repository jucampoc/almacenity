import { Injectable } from '@nestjs/common';
import type { EstadoPagoRegistrado } from '@almacenity/tipos';
import {
  EstadoFactura,
  EstadoPedido,
  MedioPago as MedioPagoPrisma,
  Origen,
  type MedioPago,
  Prisma,
} from '../generated/prisma/client';
import { ZONA_HORARIA } from '../comun/fechas/zona-horaria';
import type { Transaccion } from '../inventario/movimientos/movimientos.repository';
import { PrismaService } from '../prisma/prisma.service';

const SELECCION_FACTURA_POR_COBRAR = {
  numero: true,
  fecha: true,
  fechaVencimiento: true,
  total: true,
  saldo: true,
  pedido: {
    select: {
      numero: true,
      cliente: { select: { id: true, nombre: true } },
    },
  },
  pagos: { where: { confirmado: false }, select: { monto: true } },
} satisfies Prisma.FacturaSelect;

export type FilaFacturaPorCobrar = Prisma.FacturaGetPayload<{
  select: typeof SELECCION_FACTURA_POR_COBRAR;
}>;

const SELECCION_FACTURA_LISTADA = {
  id: true,
  numero: true,
  fecha: true,
  fechaVencimiento: true,
  total: true,
  saldo: true,
  pedido: {
    select: { ...SELECCION_FACTURA_POR_COBRAR.pedido.select, distribuidorId: true },
  },
} satisfies Prisma.FacturaSelect;

export type FilaFacturaListada = Prisma.FacturaGetPayload<{
  select: typeof SELECCION_FACTURA_LISTADA;
}> & {
  pendientes: Prisma.Decimal;
  abonado: Prisma.Decimal;
};

const SELECCION_FACTURA_COMPLETADA = {
  id: true,
  numero: true,
  fecha: true,
  total: true,
  pedido: SELECCION_FACTURA_POR_COBRAR.pedido,
} satisfies Prisma.FacturaSelect;

export type FilaFacturaCompletada = Prisma.FacturaGetPayload<{
  select: typeof SELECCION_FACTURA_COMPLETADA;
}> & {
  abonado: Prisma.Decimal;
};

export interface ResultadoFacturasCompletadas {
  filas: FilaFacturaCompletada[];
  total: number;
  abonado: Prisma.Decimal;
}

const SELECCION_PAGO_HISTORIAL = {
  id: true,
  monto: true,
  medio: true,
  fecha: true,
  nota: true,
  confirmado: true,
  cuadreId: true,
  recibidoPor: { select: { id: true, nombre: true } },
  factura: {
    select: {
      numero: true,
      pedido: SELECCION_FACTURA_POR_COBRAR.pedido,
    },
  },
} satisfies Prisma.PagoSelect;

const CONDICION_ESTADO_PAGO: Record<EstadoPagoRegistrado, Prisma.PagoWhereInput> = {
  pendiente: { confirmado: false, cuadreId: null },
  confirmado: { confirmado: true, cuadreId: null },
  cuadrado: { cuadreId: { not: null } },
};

export type FilaPagoHistorial = Prisma.PagoGetPayload<{
  select: typeof SELECCION_PAGO_HISTORIAL;
}>;

export interface ConsultaHistorialCobros {
  distribuidorId: number | null;
  clienteIds: number[] | null;
  medio: MedioPago | null;
  estado: EstadoPagoRegistrado | null;
  saltar: number;
  tomar: number;
}

export interface ConsultaFacturasCompletadas {
  distribuidorId: number | null;
  clienteIds: number[] | null;
  saltar: number;
  tomar: number;
}

const SELECCION_COBRO_FACTURA = {
  numero: true,
  fecha: true,
  fechaVencimiento: true,
  total: true,
  saldo: true,
  pedido: {
    select: {
      numero: true,
      cliente: { select: { id: true, nombre: true } },
    },
  },
  pagos: {
    orderBy: [{ fecha: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      monto: true,
      medio: true,
      fecha: true,
      confirmado: true,
      cuadreId: true,
      recibidoPor: { select: { id: true, nombre: true } },
      nota: true,
    },
  },
} satisfies Prisma.FacturaSelect;

export type FilaCobroFactura = Prisma.FacturaGetPayload<{
  select: typeof SELECCION_COBRO_FACTURA;
}>;

export interface ConsultaFacturasPorCobrar {
  distribuidorId: number | null;
  saltar: number;
  tomar: number;
  fechaCorte: string;
  clienteIds: number[] | null;
}

export interface BusquedaClientes {
  texto: string;
  digitos: string | null;
}

export interface ResultadoFacturasPorCobrar {
  filas: FilaFacturaListada[];
  total: number;
  saldo: Prisma.Decimal;
  antiguedadPromedio: Prisma.Decimal | null;
}

const OPCIONES_TRANSACCION = { maxWait: 10000, timeout: 15000 };

export interface FacturaCobrableBloqueada {
  id: number;
  saldo: Prisma.Decimal;
}

export interface DatosPago {
  facturaId: number;
  monto: Prisma.Decimal;
  medio: MedioPago;
  recibidoPorId: number;
  claveIdempotencia: string;
  nota: string | null;
}

const SELECCION_PAGO = {
  id: true,
  monto: true,
  medio: true,
  confirmado: true,
  fecha: true,
} satisfies Prisma.PagoSelect;

export type FilaPago = Prisma.PagoGetPayload<{ select: typeof SELECCION_PAGO }>;

const SELECCION_PAGO_EXISTENTE = {
  ...SELECCION_PAGO,
  facturaId: true,
  recibidoPorId: true,
  nota: true,
  factura: { select: { numero: true } },
} satisfies Prisma.PagoSelect;

export type FilaPagoExistente = Prisma.PagoGetPayload<{
  select: typeof SELECCION_PAGO_EXISTENTE;
}>;

const SELECCION_TRANSFERENCIA_PENDIENTE = {
  id: true,
  monto: true,
  fecha: true,
  recibidoPor: { select: { id: true, nombre: true } },
  factura: {
    select: {
      numero: true,
      saldo: true,
      pedido: { select: { numero: true, cliente: { select: { nombre: true } } } },
    },
  },
} satisfies Prisma.PagoSelect;

export type FilaTransferenciaPendiente = Prisma.PagoGetPayload<{
  select: typeof SELECCION_TRANSFERENCIA_PENDIENTE;
}>;

export interface FacturaBloqueada {
  id: number;
  numero: number;
  estado: EstadoFactura;
  saldo: Prisma.Decimal;
}

export interface PagoBloqueado {
  id: number;
  facturaId: number;
  medio: MedioPago;
  monto: Prisma.Decimal;
  confirmado: boolean;
}

const SELECCION_EFECTIVO_PENDIENTE = {
  id: true,
  monto: true,
  fecha: true,
  recibidoPor: { select: { id: true, nombre: true } },
  factura: {
    select: {
      numero: true,
      pedido: { select: { numero: true, cliente: { select: { nombre: true } } } },
    },
  },
} satisfies Prisma.PagoSelect;

export type FilaEfectivoPendiente = Prisma.PagoGetPayload<{
  select: typeof SELECCION_EFECTIVO_PENDIENTE;
}>;

const CLAVE_BLOQUEO_CUADRE = 7301;

const SELECCION_RESUMEN_CUADRE = {
  id: true,
  fecha: true,
  montoEsperado: true,
  montoEntregado: true,
  diferencia: true,
  distribuidor: { select: { id: true, nombre: true } },
  recibidoPor: { select: { id: true, nombre: true } },
  _count: { select: { pagos: true } },
} satisfies Prisma.CuadreEfectivoSelect;

export type FilaResumenCuadre = Prisma.CuadreEfectivoGetPayload<{
  select: typeof SELECCION_RESUMEN_CUADRE;
}>;

const SELECCION_DETALLE_CUADRE = {
  ...SELECCION_RESUMEN_CUADRE,
  pagos: {
    orderBy: [{ fecha: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      monto: true,
      fecha: true,
      recibidoPor: { select: { id: true, nombre: true } },
      factura: {
        select: {
          numero: true,
          pedido: { select: { numero: true, cliente: { select: { id: true, nombre: true } } } },
        },
      },
      excepcion: { select: { id: true, estado: true, custodia: true, resultado: true } },
    },
  },
} satisfies Prisma.CuadreEfectivoSelect;

export type FilaDetalleCuadre = Prisma.CuadreEfectivoGetPayload<{
  select: typeof SELECCION_DETALLE_CUADRE;
}>;

export interface ConsultaCuadres {
  repartidorId?: number;
  fecha: { gte?: Date; lt?: Date };
  saltar: number;
  tomar: number;
}

export interface PagoPorCuadrar {
  id: number;
  facturaId: number;
  recibidoPorId: number;
  medio: MedioPago;
  monto: Prisma.Decimal;
  confirmado: boolean;
  cuadreId: number | null;
}

export interface DatosCuadre {
  distribuidorId: number;
  recibidoPorId: number;
  montoEsperado: Prisma.Decimal;
  montoEntregado: Prisma.Decimal;
  diferencia: Prisma.Decimal;
}

const FACTURA_VIGENTE = {
  estado: { not: EstadoFactura.anulada },
} satisfies Prisma.FacturaWhereInput;
const FACTURA_ANULADA = { estado: EstadoFactura.anulada } satisfies Prisma.FacturaWhereInput;
const EXCEPCION_ABIERTA = { estado: 'abierta' } satisfies Prisma.ExcepcionPagoWhereInput;

const SELECCION_PAGO_EN_REVISION = {
  id: true,
  monto: true,
  fecha: true,
  recibidoPor: { select: { id: true, nombre: true } },
  factura: {
    select: {
      numero: true,
      pedido: { select: { numero: true, cliente: { select: { nombre: true } } } },
    },
  },
} satisfies Prisma.PagoSelect;

export type FilaPagoEnRevision = Prisma.PagoGetPayload<{
  select: typeof SELECCION_PAGO_EN_REVISION;
}>;

export interface ConsultaPaginada {
  saltar: number;
  tomar: number;
}

@Injectable()
export class FinanzasRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listarFacturasPorCobrar(
    consulta: ConsultaFacturasPorCobrar,
  ): Promise<ResultadoFacturasPorCobrar> {
    const where: Prisma.FacturaWhereInput = {
      estado: { not: EstadoFactura.anulada },
      saldo: { gt: 0 },
      pedido: {
        estado: EstadoPedido.entregado,
        ...(consulta.distribuidorId === null ? {} : { distribuidorId: consulta.distribuidorId }),
        ...(consulta.clienteIds === null ? {} : { clienteId: { in: consulta.clienteIds } }),
      },
    };
    return this.prisma.$transaction(
      async function (tx) {
        const facturas = await tx.factura.findMany({
          where,
          select: SELECCION_FACTURA_LISTADA,
          orderBy: [{ fechaVencimiento: { sort: 'asc', nulls: 'last' } }, { numero: 'asc' }],
          skip: consulta.saltar,
          take: consulta.tomar,
        });
        const sumas =
          facturas.length === 0
            ? []
            : await tx.pago.groupBy({
                by: ['facturaId', 'confirmado'],
                where: {
                  facturaId: {
                    in: facturas.map(function (factura) {
                      return factura.id;
                    }),
                  },
                },
                _sum: { monto: true },
              });
        const agregado = await tx.factura.aggregate({
          where,
          _count: { _all: true },
          _sum: { saldo: true },
        });
        const antiguedad = await tx.$queryRaw<{ promedio: Prisma.Decimal | null }[]>`
        SELECT avg(${consulta.fechaCorte}::date - (f.fecha AT TIME ZONE ${ZONA_HORARIA})::date)
                 AS promedio
        FROM facturas f
        JOIN pedidos p ON p.id = f.pedido_id
        WHERE f.estado <> 'anulada'
          AND f.saldo > 0
          AND p.estado = 'entregado'
          AND (${consulta.distribuidorId}::int IS NULL
               OR p.distribuidor_id = ${consulta.distribuidorId}::int)
          AND (${consulta.clienteIds}::int[] IS NULL
               OR p.cliente_id = ANY(${consulta.clienteIds}::int[]))`;
        const promedio = antiguedad[0]?.promedio ?? null;
        return {
          filas: facturas.map(function (factura) {
            let pendientes = new Prisma.Decimal(0);
            let abonado = new Prisma.Decimal(0);
            for (const suma of sumas) {
              if (suma.facturaId === factura.id) {
                const monto = suma._sum.monto ?? new Prisma.Decimal(0);
                if (suma.confirmado) {
                  abonado = abonado.plus(monto);
                } else {
                  pendientes = pendientes.plus(monto);
                }
              }
            }
            return { ...factura, pendientes, abonado };
          }),
          total: agregado._count._all,
          saldo: agregado._sum.saldo ?? new Prisma.Decimal(0),
          antiguedadPromedio: promedio === null ? null : new Prisma.Decimal(promedio),
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  listarFacturasCompletadas(
    consulta: ConsultaFacturasCompletadas,
  ): Promise<ResultadoFacturasCompletadas> {
    const where: Prisma.FacturaWhereInput = {
      estado: EstadoFactura.pagada,
      saldo: 0,
      pedido: {
        ...(consulta.distribuidorId === null
          ? {}
          : { estado: EstadoPedido.entregado, distribuidorId: consulta.distribuidorId }),
        ...(consulta.clienteIds === null ? {} : { clienteId: { in: consulta.clienteIds } }),
      },
    };
    return this.prisma.$transaction(
      async function (tx) {
        const facturas = await tx.factura.findMany({
          where,
          select: SELECCION_FACTURA_COMPLETADA,
          orderBy: { numero: 'desc' },
          skip: consulta.saltar,
          take: consulta.tomar,
        });
        const sumas =
          facturas.length === 0
            ? []
            : await tx.pago.groupBy({
                by: ['facturaId'],
                where: {
                  confirmado: true,
                  facturaId: {
                    in: facturas.map(function (factura) {
                      return factura.id;
                    }),
                  },
                },
                _sum: { monto: true },
              });
        const total = await tx.factura.count({ where });
        const abonado = await tx.pago.aggregate({
          where: { confirmado: true, factura: where },
          _sum: { monto: true },
        });
        const filas = facturas.map(function (factura) {
          const suma = sumas.find(function (fila) {
            return fila.facturaId === factura.id;
          });
          return { ...factura, abonado: suma?._sum.monto ?? new Prisma.Decimal(0) };
        });
        return {
          filas,
          total,
          abonado: abonado._sum.monto ?? new Prisma.Decimal(0),
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  listarHistorialCobros(consulta: ConsultaHistorialCobros): Promise<[FilaPagoHistorial[], number]> {
    const where: Prisma.PagoWhereInput = {
      ...(consulta.medio === null ? {} : { medio: consulta.medio }),
      ...(consulta.estado === null ? {} : CONDICION_ESTADO_PAGO[consulta.estado]),
      factura: {
        estado: { not: EstadoFactura.anulada },
        pedido: {
          ...(consulta.distribuidorId === null
            ? {}
            : { estado: EstadoPedido.entregado, distribuidorId: consulta.distribuidorId }),
          ...(consulta.clienteIds === null ? {} : { clienteId: { in: consulta.clienteIds } }),
        },
      },
    };
    return this.prisma.$transaction(
      [
        this.prisma.pago.findMany({
          where,
          select: SELECCION_PAGO_HISTORIAL,
          orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
          skip: consulta.saltar,
          take: consulta.tomar,
        }),
        this.prisma.pago.count({ where }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async buscarClientesIds(busqueda: BusquedaClientes): Promise<number[]> {
    const filas = await this.prisma.$queryRaw<{ id: number }[]>`
      SELECT c.id
      FROM clientes c
      WHERE strpos(lower(c.nombre), lower(${busqueda.texto}::text)) > 0
         OR (
           ${busqueda.digitos}::text IS NOT NULL
           AND strpos(regexp_replace(c.telefono, '[^0-9]', '', 'g'), ${busqueda.digitos}::text) > 0
         )`;
    return filas.map(function (fila) {
      return fila.id;
    });
  }

  listarTransferenciasPendientes(
    consulta: ConsultaPaginada,
  ): Promise<[FilaTransferenciaPendiente[], number]> {
    const where: Prisma.PagoWhereInput = {
      medio: MedioPagoPrisma.transferencia,
      confirmado: false,
      factura: FACTURA_VIGENTE,
    };
    return this.prisma.$transaction([
      this.prisma.pago.findMany({
        where,
        select: SELECCION_TRANSFERENCIA_PENDIENTE,
        orderBy: [{ fecha: 'asc' }, { id: 'asc' }],
        skip: consulta.saltar,
        take: consulta.tomar,
      }),
      this.prisma.pago.count({ where }),
    ]);
  }

  listarTransferenciasEnRevision(): Promise<FilaPagoEnRevision[]> {
    return this.prisma.pago.findMany({
      where: { medio: MedioPagoPrisma.transferencia, excepcion: { is: EXCEPCION_ABIERTA } },
      select: SELECCION_PAGO_EN_REVISION,
      orderBy: [{ fecha: 'asc' }, { id: 'asc' }],
    });
  }

  listarEfectivoEnRevision(): Promise<FilaPagoEnRevision[]> {
    return this.prisma.pago.findMany({
      where: { medio: MedioPagoPrisma.efectivo, excepcion: { is: EXCEPCION_ABIERTA } },
      select: SELECCION_PAGO_EN_REVISION,
      orderBy: [{ fecha: 'asc' }, { id: 'asc' }],
    });
  }

  contarEfectivoEnRevisionDe(tx: Transaccion, repartidorId: number): Promise<number> {
    return tx.pago.count({
      where: {
        recibidoPorId: repartidorId,
        medio: MedioPagoPrisma.efectivo,
        confirmado: false,
        cuadreId: null,
        factura: FACTURA_ANULADA,
      },
    });
  }

  listarEfectivoPendiente(): Promise<FilaEfectivoPendiente[]> {
    return this.prisma.pago.findMany({
      where: {
        medio: MedioPagoPrisma.efectivo,
        confirmado: false,
        cuadreId: null,
        factura: FACTURA_VIGENTE,
      },
      select: SELECCION_EFECTIVO_PENDIENTE,
      orderBy: [{ fecha: 'asc' }, { id: 'asc' }],
    });
  }

  listarCuadres(consulta: ConsultaCuadres): Promise<[FilaResumenCuadre[], number]> {
    const where: Prisma.CuadreEfectivoWhereInput = {
      distribuidorId: consulta.repartidorId,
      fecha: consulta.fecha,
    };
    return this.prisma.$transaction([
      this.prisma.cuadreEfectivo.findMany({
        where,
        select: SELECCION_RESUMEN_CUADRE,
        orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
        skip: consulta.saltar,
        take: consulta.tomar,
      }),
      this.prisma.cuadreEfectivo.count({ where }),
    ]);
  }

  listarRepartidoresConCuadres(): Promise<{ id: number; nombre: string }[]> {
    return this.prisma.usuario.findMany({
      where: { activo: true, cuadresComoDistribuidor: { some: {} } },
      select: { id: true, nombre: true },
    });
  }

  buscarCuadre(id: number): Promise<FilaDetalleCuadre | null> {
    return this.prisma.cuadreEfectivo.findUnique({
      where: { id },
      select: SELECCION_DETALLE_CUADRE,
    });
  }

  enTransaccion<T>(operacion: (tx: Transaccion) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(operacion, OPCIONES_TRANSACCION);
  }

  async bloquearFacturaCobrable(
    tx: Transaccion,
    numero: number,
    distribuidorId: number,
  ): Promise<FacturaCobrableBloqueada | null> {
    const filas = await tx.$queryRaw<FacturaCobrableBloqueada[]>`
      SELECT f.id, f.saldo
      FROM facturas f
      JOIN pedidos p ON p.id = f.pedido_id
      WHERE f.numero = ${numero}
        AND f.estado <> 'anulada'
        AND f.saldo > 0
        AND p.estado = 'entregado'
        AND p.distribuidor_id = ${distribuidorId}
      FOR UPDATE OF f`;
    const fila = filas[0];
    return fila ? { id: fila.id, saldo: new Prisma.Decimal(fila.saldo) } : null;
  }

  async bloquearFacturaConSaldo(
    tx: Transaccion,
    numero: number,
  ): Promise<FacturaCobrableBloqueada | null> {
    const filas = await tx.$queryRaw<FacturaCobrableBloqueada[]>`
      SELECT f.id, f.saldo
      FROM facturas f
      WHERE f.numero = ${numero}
        AND f.estado <> 'anulada'
        AND f.saldo > 0
      FOR UPDATE OF f`;
    const fila = filas[0];
    return fila ? { id: fila.id, saldo: new Prisma.Decimal(fila.saldo) } : null;
  }

  buscarCobroFactura(
    numero: number,
    distribuidorId: number | null,
  ): Promise<FilaCobroFactura | null> {
    return this.prisma.factura.findFirst({
      where: {
        numero,
        estado: { not: EstadoFactura.anulada },
        ...(distribuidorId === null
          ? {}
          : { pedido: { estado: EstadoPedido.entregado, distribuidorId } }),
      },
      select: SELECCION_COBRO_FACTURA,
    });
  }

  async bloquearClave(tx: Transaccion, clave: string): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${clave}, 1))`;
  }

  buscarPagoPorClave(
    claveIdempotencia: string,
    tx: Transaccion = this.prisma,
  ): Promise<FilaPagoExistente | null> {
    return tx.pago.findUnique({
      where: { claveIdempotencia },
      select: SELECCION_PAGO_EXISTENTE,
    });
  }

  async sumarPagosPendientes(tx: Transaccion, facturaId: number): Promise<Prisma.Decimal> {
    const resultado = await tx.pago.aggregate({
      where: { facturaId, confirmado: false },
      _sum: { monto: true },
    });
    return resultado._sum.monto ?? new Prisma.Decimal(0);
  }

  crearPago(tx: Transaccion, datos: DatosPago): Promise<FilaPago> {
    return tx.pago.create({
      data: { ...datos, confirmado: false, origen: Origen.persona },
      select: SELECCION_PAGO,
    });
  }

  buscarFacturaPorCobrar(id: number, tx: Transaccion = this.prisma): Promise<FilaFacturaPorCobrar> {
    return tx.factura.findUniqueOrThrow({ where: { id }, select: SELECCION_FACTURA_POR_COBRAR });
  }

  async buscarFacturaDePago(tx: Transaccion, pagoId: number): Promise<number | null> {
    const filas = await tx.$queryRaw<{ facturaId: number }[]>`
      SELECT factura_id AS "facturaId" FROM pagos WHERE id = ${pagoId}`;
    return filas[0]?.facturaId ?? null;
  }

  async bloquearFactura(tx: Transaccion, facturaId: number): Promise<FacturaBloqueada> {
    const filas = await tx.$queryRaw<FacturaBloqueada[]>`
      SELECT id, numero, estado::text AS estado, saldo
      FROM facturas
      WHERE id = ${facturaId}
      FOR UPDATE`;
    const fila = filas[0];
    return { ...fila, saldo: new Prisma.Decimal(fila.saldo) };
  }

  async bloquearPago(tx: Transaccion, pagoId: number): Promise<PagoBloqueado> {
    const filas = await tx.$queryRaw<PagoBloqueado[]>`
      SELECT id, factura_id AS "facturaId", medio::text AS medio, monto, confirmado
      FROM pagos
      WHERE id = ${pagoId}
      FOR UPDATE`;
    const fila = filas[0];
    return { ...fila, monto: new Prisma.Decimal(fila.monto) };
  }

  async confirmarPago(tx: Transaccion, pagoId: number, confirmadoPorId: number): Promise<void> {
    await tx.pago.update({ where: { id: pagoId }, data: { confirmado: true, confirmadoPorId } });
  }

  async actualizarSaldo(
    tx: Transaccion,
    facturaId: number,
    saldo: Prisma.Decimal,
    estado: EstadoFactura,
  ): Promise<void> {
    await tx.factura.update({ where: { id: facturaId }, data: { saldo, estado } });
  }

  async bloquearCuadreDeRepartidor(tx: Transaccion, repartidorId: number): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${CLAVE_BLOQUEO_CUADRE}::int, ${repartidorId}::int)`;
  }

  buscarRepartidor(tx: Transaccion, id: number): Promise<{ id: number; nombre: string } | null> {
    return tx.usuario.findUnique({ where: { id }, select: { id: true, nombre: true } });
  }

  listarPagosPorCuadrar(
    tx: Transaccion,
    repartidorId: number,
  ): Promise<{ id: number; facturaId: number }[]> {
    return tx.pago.findMany({
      where: {
        recibidoPorId: repartidorId,
        medio: MedioPagoPrisma.efectivo,
        confirmado: false,
        cuadreId: null,
        factura: FACTURA_VIGENTE,
      },
      select: { id: true, facturaId: true },
      orderBy: { id: 'asc' },
    });
  }

  async bloquearFacturas(tx: Transaccion, ids: number[]): Promise<FacturaBloqueada[]> {
    const filas = await tx.$queryRaw<FacturaBloqueada[]>`
      SELECT id, numero, estado::text AS estado, saldo
      FROM facturas
      WHERE id = ANY(${ids})
      ORDER BY id
      FOR UPDATE`;
    return filas.map(function (fila) {
      return { ...fila, saldo: new Prisma.Decimal(fila.saldo) };
    });
  }

  async bloquearPagosPorCuadrar(tx: Transaccion, ids: number[]): Promise<PagoPorCuadrar[]> {
    const filas = await tx.$queryRaw<PagoPorCuadrar[]>`
      SELECT id, factura_id AS "facturaId", recibido_por AS "recibidoPorId",
        medio::text AS medio, monto, confirmado, cuadre_id AS "cuadreId"
      FROM pagos
      WHERE id = ANY(${ids})
      ORDER BY id
      FOR UPDATE`;
    return filas.map(function (fila) {
      return { ...fila, monto: new Prisma.Decimal(fila.monto) };
    });
  }

  crearCuadre(tx: Transaccion, datos: DatosCuadre): Promise<{ id: number; fecha: Date }> {
    return tx.cuadreEfectivo.create({ data: datos, select: { id: true, fecha: true } });
  }

  async confirmarPagosEnCuadre(
    tx: Transaccion,
    ids: number[],
    confirmadoPorId: number,
    cuadreId: number,
  ): Promise<void> {
    await tx.pago.updateMany({
      where: { id: { in: ids } },
      data: { confirmado: true, confirmadoPorId, cuadreId },
    });
  }
}
