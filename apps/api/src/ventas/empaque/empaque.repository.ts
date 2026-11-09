import { Injectable } from '@nestjs/common';
import { EstadoPedido, type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

const SELECCION_POR_EMPACAR = {
  numero: true,
  creadoEn: true,
  nota: true,
  cliente: { select: { id: true, nombre: true } },
  detalles: {
    orderBy: { id: 'asc' },
    select: {
      varianteId: true,
      cantidad: true,
      variante: {
        select: {
          nombre: true,
          codigo: true,
          producto: {
            select: {
              codigo: true,
              nombre: true,
              manejaVariantes: true,
              ubicacion: { select: { id: true, cuarto: true, caja: true } },
            },
          },
        },
      },
    },
  },
} satisfies Prisma.PedidoSelect;

export type FilaPedidoPorEmpacar = Prisma.PedidoGetPayload<{
  select: typeof SELECCION_POR_EMPACAR;
}>;

export interface ConsultaPedidosPorEmpacar {
  saltar: number;
  tomar: number;
}

@Injectable()
export class EmpaqueRepository {
  constructor(private readonly prisma: PrismaService) {}

  listarPorEmpacar(consulta: ConsultaPedidosPorEmpacar): Promise<[FilaPedidoPorEmpacar[], number]> {
    const where: Prisma.PedidoWhereInput = { estado: EstadoPedido.facturado };
    return this.prisma.$transaction([
      this.prisma.pedido.findMany({
        where,
        select: SELECCION_POR_EMPACAR,
        orderBy: [{ creadoEn: 'asc' }, { numero: 'asc' }],
        skip: consulta.saltar,
        take: consulta.tomar,
      }),
      this.prisma.pedido.count({ where }),
    ]);
  }
}
