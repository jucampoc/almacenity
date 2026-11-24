import { Injectable } from '@nestjs/common';
import {
  EstadoDevolucion,
  Prisma,
  type EstadoFactura,
  type FormaPago,
  type PeriodicidadCuotas,
} from '../../generated/prisma/client';
import type { ClienteFiltroFacturas } from '@almacenity/tipos';
import { PrismaService } from '../../prisma/prisma.service';
import { empresaExigida } from '../../comun/contexto/contexto-peticion';
import { siguienteNumero } from '../numeracion';
import type { Transaccion } from '../../inventario/movimientos/movimientos.repository';
import {
  custodiaInicial,
  NOTA_APERTURA_INCOHERENTE,
  type DatosPagoParaCustodia,
} from '../../finanzas/excepciones/reglas-excepciones';
import { SELECCION_CLIENTE } from '../clientes/clientes.repository';

const INCLUSION_FACTURA = {
  pedido: {
    select: {
      numero: true,
      estado: true,
      actualizadoEn: true,
      cliente: { select: SELECCION_CLIENTE },
    },
  },
} satisfies Prisma.FacturaInclude;

export type FacturaConPedido = Prisma.FacturaGetPayload<{ include: typeof INCLUSION_FACTURA }>;

export const SELECCION_CUOTAS_PERSISTIDAS = {
  orderBy: { numero: 'asc' },
  select: { numero: true, fecha: true, vencimiento: true, monto: true },
} satisfies Prisma.Factura$cuotasArgs;

export const SELECCION_CREDITOS_APROBADOS = {
  where: { estado: EstadoDevolucion.aprobada },
  select: { montoCredito: true },
} satisfies Prisma.PedidoDetalle$devolucionesArgs;

const SELECCION_DETALLE = {
  numero: true,
  fecha: true,
  formaPago: true,
  fechaVencimiento: true,
  periodicidadCuotas: true,
  numeroCuotas: true,
  fechaInicioCuotas: true,
  total: true,
  saldo: true,
  estado: true,
  cuotas: SELECCION_CUOTAS_PERSISTIDAS,
  pagos: {
    orderBy: { id: 'asc' },
    select: {
      id: true,
      monto: true,
      medio: true,
      fecha: true,
      confirmado: true,
      cuadreId: true,
      recibidoPor: { select: { id: true, nombre: true } },
      excepcion: { select: { id: true, estado: true, custodia: true, resultado: true } },
    },
  },
  pedido: {
    select: {
      numero: true,
      estado: true,
      cliente: { select: { id: true, nombre: true } },
      detalles: {
        orderBy: { id: 'asc' },
        select: {
          varianteId: true,
          cantidad: true,
          precioUnitario: true,
          devoluciones: SELECCION_CREDITOS_APROBADOS,
          variante: {
            select: {
              nombre: true,
              codigo: true,
              producto: { select: { codigo: true, nombre: true, manejaVariantes: true } },
            },
          },
        },
      },
    },
  },
} satisfies Prisma.FacturaSelect;

export type FacturaDetallada = Prisma.FacturaGetPayload<{ select: typeof SELECCION_DETALLE }>;

export interface FacturaParaAnular {
  id: number;
  estado: EstadoFactura;
  pedido: { id: number; numero: number };
}

export interface DatosFacturaNueva {
  empresaId: number;
  numero: number;
  pedidoId: number;
  fecha: Date;
  formaPago: FormaPago;
  fechaVencimiento: Date | null;
  periodicidadCuotas: PeriodicidadCuotas | null;
  numeroCuotas: number | null;
  fechaInicioCuotas: Date | null;
  total: Prisma.Decimal;
  cuotas: CuotaNueva[];
}

export interface CuotaNueva {
  numero: number;
  fecha: Date;
  vencimiento: Date;
  monto: Prisma.Decimal;
}

const INCLUSION_LISTADO = {
  pedido: {
    select: {
      numero: true,
      cliente: { select: { id: true, nombre: true } },
    },
  },
} satisfies Prisma.FacturaInclude;

export type FacturaListada = Prisma.FacturaGetPayload<{ include: typeof INCLUSION_LISTADO }>;

export interface ConsultaFacturas {
  estado?: EstadoFactura;
  clienteId?: number;
  fecha: Prisma.DateTimeFilter;
  saltar: number;
  tomar: number;
}

@Injectable()
export class FacturasRepository {
  constructor(private readonly prisma: PrismaService) {}

  buscarDetalle(numero: number, tx?: Transaccion): Promise<FacturaDetallada | null> {
    const where = { empresaId_numero: { empresaId: empresaExigida(), numero } };
    if (tx) {
      return tx.factura.findUnique({ where, select: SELECCION_DETALLE });
    }
    return this.prisma.enEmpresa(
      function (consistente) {
        return consistente.factura.findUnique({ where, select: SELECCION_DETALLE });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  buscarParaAnular(tx: Transaccion, numero: number): Promise<FacturaParaAnular | null> {
    return tx.factura.findUnique({
      where: { empresaId_numero: { empresaId: empresaExigida(), numero } },
      select: { id: true, estado: true, pedido: { select: { id: true, numero: true } } },
    });
  }

  async bloquearFactura(tx: Transaccion, id: number): Promise<void> {
    await tx.$queryRaw`
      SELECT id FROM facturas WHERE empresa_id = ${empresaExigida()} AND id = ${id} FOR UPDATE`;
  }

  async abrirExcepciones(
    tx: Transaccion,
    facturaId: number,
    usuarioId: number,
    fecha: Date,
  ): Promise<void> {
    const empresaId = empresaExigida();
    const pagos = await tx.$queryRaw<(DatosPagoParaCustodia & { id: number })[]>`
      SELECT p.id, p.medio::text AS medio, p.confirmado, p.cuadre_id AS "cuadreId",
        p.recibido_por AS "recibidoPorId", c.recibido_por AS "cuadreRecibidoPorId"
      FROM pagos p
      LEFT JOIN cuadres_efectivo c ON c.empresa_id = p.empresa_id AND c.id = p.cuadre_id
      WHERE p.empresa_id = ${empresaId} AND p.factura_id = ${facturaId}
        AND NOT EXISTS (SELECT 1 FROM excepciones_pago e WHERE e.pago_id = p.id)
      ORDER BY p.id
      FOR UPDATE OF p`;
    for (const pago of pagos) {
      const inicial = custodiaInicial(pago);
      const excepcion = await tx.excepcionPago.create({
        data: {
          empresaId,
          pagoId: pago.id,
          facturaId,
          custodia: inicial.custodia,
          custodioId: inicial.custodioId,
          abiertaEn: fecha,
          abiertaPorId: usuarioId,
        },
        select: { id: true },
      });
      await tx.excepcionPagoEvento.create({
        data: {
          empresaId,
          excepcionId: excepcion.id,
          tipo: 'abierta',
          registradoPorId: usuarioId,
          custodiaResultante: inicial.custodia,
          custodioResultanteId: inicial.custodioId,
          nota: inicial.incoherente ? NOTA_APERTURA_INCOHERENTE : null,
          fechaHecho: fecha,
        },
      });
    }
  }

  contarPagos(tx: Transaccion, facturaId: number): Promise<number> {
    return tx.pago.count({ where: { empresaId: empresaExigida(), facturaId } });
  }

  contarExcepcionesAbiertas(tx: Transaccion, facturaId: number): Promise<number> {
    return tx.excepcionPago.count({
      where: { empresaId: empresaExigida(), facturaId, estado: 'abierta' },
    });
  }

  async marcarAnulada(tx: Transaccion, id: number): Promise<void> {
    await tx.factura.update({
      where: { id, empresaId: empresaExigida() },
      data: { estado: 'anulada' },
    });
  }

  buscarClientePorId(id: number): Promise<ClienteFiltroFacturas | null> {
    return this.prisma.enEmpresa(function (tx) {
      return tx.cliente.findUnique({
        where: { id, empresaId: empresaExigida() },
        select: { id: true, nombre: true },
      });
    });
  }

  buscarClientesPorNombre(texto: string | null): Promise<ClienteFiltroFacturas[]> {
    const empresaId = empresaExigida();
    return this.prisma.enEmpresa(function (tx) {
      return tx.$queryRaw<ClienteFiltroFacturas[]>`
      SELECT c.id, c.nombre
      FROM clientes c
      WHERE c.empresa_id = ${empresaId}
        AND (${texto}::text IS NULL OR strpos(lower(c.nombre), lower(${texto}::text)) > 0)`;
    });
  }

  listar(consulta: ConsultaFacturas): Promise<[FacturaListada[], number]> {
    const where: Prisma.FacturaWhereInput = {
      empresaId: empresaExigida(),
      estado: consulta.estado ?? { not: 'anulada' },
      fecha: consulta.fecha,
      pedido: consulta.clienteId === undefined ? undefined : { clienteId: consulta.clienteId },
    };
    return this.prisma.enEmpresaPorLotes(function (cliente) {
      return [
        cliente.factura.findMany({
          where,
          include: INCLUSION_LISTADO,
          orderBy: { numero: 'desc' },
          skip: consulta.saltar,
          take: consulta.tomar,
        }),
        cliente.factura.count({ where }),
      ];
    });
  }

  siguienteNumero(tx: Transaccion, empresaId: number): Promise<number> {
    return siguienteNumero(tx, 'facturas', empresaId);
  }

  buscarPorPedido(tx: Transaccion, pedidoId: number): Promise<FacturaConPedido | null> {
    return tx.factura.findUnique({
      where: { pedidoId, empresaId: empresaExigida() },
      include: INCLUSION_FACTURA,
    });
  }

  async crear(tx: Transaccion, datos: DatosFacturaNueva): Promise<FacturaConPedido> {
    await tx.pedido.update({
      where: { id: datos.pedidoId, empresaId: datos.empresaId },
      data: { estado: 'facturado' },
    });
    const { cuotas, ...factura } = datos;
    return tx.factura.create({
      data: {
        ...factura,
        saldo: datos.total,
        ...(cuotas.length > 0 ? { cuotas: { create: cuotas } } : {}),
      },
      include: INCLUSION_FACTURA,
    });
  }
}
