import { Injectable } from '@nestjs/common';
import type { EstadoDevolucion, Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

const SELECCION_DEVOLUCION = {
  id: true,
  creadoEn: true,
  estado: true,
  cantidad: true,
  motivo: true,
  montoCredito: true,
  fechaResolucion: true,
  resueltoPor: { select: { id: true, nombre: true } },
  _count: { select: { fotos: true } },
  pedidoDetalle: {
    select: {
      varianteId: true,
      cantidad: true,
      precioUnitario: true,
      pedido: {
        select: {
          numero: true,
          estado: true,
          cliente: { select: { id: true, nombre: true } },
        },
      },
      variante: {
        select: {
          nombre: true,
          codigo: true,
          producto: { select: { codigo: true, nombre: true, manejaVariantes: true } },
        },
      },
    },
  },
} satisfies Prisma.DevolucionSelect;

export type FilaDevolucion = Prisma.DevolucionGetPayload<{
  select: typeof SELECCION_DEVOLUCION;
}>;

export interface ConsultaDevoluciones {
  estado?: EstadoDevolucion;
  saltar: number;
  tomar: number;
}

@Injectable()
export class DevolucionesRepository {
  constructor(private readonly prisma: PrismaService) {}

  listar(consulta: ConsultaDevoluciones): Promise<[FilaDevolucion[], number]> {
    const where: Prisma.DevolucionWhereInput = { estado: consulta.estado };
    return this.prisma.$transaction([
      this.prisma.devolucion.findMany({
        where,
        select: SELECCION_DEVOLUCION,
        orderBy: [{ creadoEn: 'desc' }, { id: 'desc' }],
        skip: consulta.saltar,
        take: consulta.tomar,
      }),
      this.prisma.devolucion.count({ where }),
    ]);
  }
}
