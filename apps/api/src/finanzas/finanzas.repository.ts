import { Injectable } from '@nestjs/common';
import { EstadoFactura, EstadoPedido, type Prisma } from '../generated/prisma/client';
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

export interface ConsultaFacturasPorCobrar {
  distribuidorId: number;
  saltar: number;
  tomar: number;
}

@Injectable()
export class FinanzasRepository {
  constructor(private readonly prisma: PrismaService) {}

  listarFacturasPorCobrar(
    consulta: ConsultaFacturasPorCobrar,
  ): Promise<[FilaFacturaPorCobrar[], number]> {
    const where: Prisma.FacturaWhereInput = {
      estado: { not: EstadoFactura.anulada },
      saldo: { gt: 0 },
      pedido: { estado: EstadoPedido.entregado, distribuidorId: consulta.distribuidorId },
    };
    return this.prisma.$transaction([
      this.prisma.factura.findMany({
        where,
        select: SELECCION_FACTURA_POR_COBRAR,
        orderBy: [{ fechaVencimiento: { sort: 'asc', nulls: 'last' } }, { numero: 'asc' }],
        skip: consulta.saltar,
        take: consulta.tomar,
      }),
      this.prisma.factura.count({ where }),
    ]);
  }
}
