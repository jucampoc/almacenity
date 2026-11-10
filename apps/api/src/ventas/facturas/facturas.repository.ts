import { Injectable } from '@nestjs/common';
import type { EstadoFactura, FormaPago, Prisma } from '../../generated/prisma/client';
import type { ClienteFiltroFacturas } from '@almacenity/tipos';
import { PrismaService } from '../../prisma/prisma.service';
import type { Transaccion } from '../../inventario/movimientos/movimientos.repository';
import { SELECCION_CLIENTE } from '../clientes/clientes.repository';

const CLAVE_BLOQUEO_NUMERO = 'facturas.numero';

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

const SELECCION_DETALLE = {
  numero: true,
  fecha: true,
  formaPago: true,
  fechaVencimiento: true,
  total: true,
  saldo: true,
  estado: true,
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
  numero: number;
  pedidoId: number;
  fecha: Date;
  formaPago: FormaPago;
  fechaVencimiento: Date | null;
  total: Prisma.Decimal;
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

  buscarDetalle(numero: number, tx: Transaccion = this.prisma): Promise<FacturaDetallada | null> {
    return tx.factura.findUnique({ where: { numero }, select: SELECCION_DETALLE });
  }

  buscarParaAnular(tx: Transaccion, numero: number): Promise<FacturaParaAnular | null> {
    return tx.factura.findUnique({
      where: { numero },
      select: { id: true, estado: true, pedido: { select: { id: true, numero: true } } },
    });
  }

  async marcarAnulada(tx: Transaccion, id: number): Promise<void> {
    await tx.factura.update({ where: { id }, data: { estado: 'anulada' } });
  }

  buscarClientePorId(id: number): Promise<ClienteFiltroFacturas | null> {
    return this.prisma.cliente.findUnique({ where: { id }, select: { id: true, nombre: true } });
  }

  buscarClientesPorNombre(texto: string | null): Promise<ClienteFiltroFacturas[]> {
    return this.prisma.$queryRaw<ClienteFiltroFacturas[]>`
      SELECT c.id, c.nombre
      FROM clientes c
      WHERE ${texto}::text IS NULL OR strpos(lower(c.nombre), lower(${texto}::text)) > 0`;
  }

  listar(consulta: ConsultaFacturas): Promise<[FacturaListada[], number]> {
    const where: Prisma.FacturaWhereInput = {
      estado: consulta.estado ?? { not: 'anulada' },
      fecha: consulta.fecha,
      pedido: consulta.clienteId === undefined ? undefined : { clienteId: consulta.clienteId },
    };
    return this.prisma.$transaction([
      this.prisma.factura.findMany({
        where,
        include: INCLUSION_LISTADO,
        orderBy: { numero: 'desc' },
        skip: consulta.saltar,
        take: consulta.tomar,
      }),
      this.prisma.factura.count({ where }),
    ]);
  }

  async siguienteNumero(tx: Transaccion): Promise<number> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${CLAVE_BLOQUEO_NUMERO}, 0))`;
    const filas = await tx.$queryRaw<{ siguiente: number }[]>`
      SELECT (COALESCE(MAX(numero), 0) + 1)::int AS siguiente FROM facturas`;
    return filas[0].siguiente;
  }

  buscarPorPedido(tx: Transaccion, pedidoId: number): Promise<FacturaConPedido | null> {
    return tx.factura.findUnique({ where: { pedidoId }, include: INCLUSION_FACTURA });
  }

  async crear(tx: Transaccion, datos: DatosFacturaNueva): Promise<FacturaConPedido> {
    await tx.pedido.update({ where: { id: datos.pedidoId }, data: { estado: 'facturado' } });
    return tx.factura.create({
      data: { ...datos, saldo: datos.total },
      include: INCLUSION_FACTURA,
    });
  }
}
