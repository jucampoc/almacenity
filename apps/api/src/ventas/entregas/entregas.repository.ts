import { Injectable } from '@nestjs/common';
import { EstadoPedido, type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

const SELECCION_ENTREGA = {
  numero: true,
  estado: true,
  creadoEn: true,
  nota: true,
  cliente: { select: { id: true, nombre: true, telefono: true, direccion: true } },
  detalles: {
    orderBy: { id: 'asc' },
    select: {
      varianteId: true,
      cantidad: true,
      variante: {
        select: {
          nombre: true,
          codigo: true,
          producto: { select: { codigo: true, nombre: true, manejaVariantes: true } },
        },
      },
    },
  },
} satisfies Prisma.PedidoSelect;

export type FilaEntrega = Prisma.PedidoGetPayload<{ select: typeof SELECCION_ENTREGA }>;

const ORDEN_ENTREGAS: Prisma.PedidoOrderByWithRelationInput[] = [
  { creadoEn: 'asc' },
  { numero: 'asc' },
];

@Injectable()
export class EntregasRepository {
  constructor(private readonly prisma: PrismaService) {}

  listarDisponibles(): Promise<FilaEntrega[]> {
    return this.prisma.pedido.findMany({
      where: { estado: EstadoPedido.empacado, distribuidorId: null },
      select: SELECCION_ENTREGA,
      orderBy: ORDEN_ENTREGAS,
    });
  }

  listarAsignadas(distribuidorId: number): Promise<FilaEntrega[]> {
    return this.prisma.pedido.findMany({
      where: {
        distribuidorId,
        estado: { in: [EstadoPedido.empacado, EstadoPedido.en_reparto] },
      },
      select: SELECCION_ENTREGA,
      orderBy: ORDEN_ENTREGAS,
    });
  }
}
