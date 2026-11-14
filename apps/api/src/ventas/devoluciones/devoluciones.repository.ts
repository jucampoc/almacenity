import { Injectable } from '@nestjs/common';
import type { EstadoDevolucion, Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

const SELECCION_BASE = {
  id: true,
  creadoEn: true,
  estado: true,
  cantidad: true,
  motivo: true,
  montoCredito: true,
  fechaResolucion: true,
  resueltoPor: { select: { id: true, nombre: true } },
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

const SELECCION_DEVOLUCION = {
  ...SELECCION_BASE,
  _count: { select: { fotos: true } },
} satisfies Prisma.DevolucionSelect;

const SELECCION_DETALLE = {
  ...SELECCION_BASE,
  fotos: { orderBy: { id: 'asc' }, select: { id: true, url: true } },
} satisfies Prisma.DevolucionSelect;

export type FilaDevolucionBase = Prisma.DevolucionGetPayload<{
  select: typeof SELECCION_BASE;
}>;

export type FilaDevolucion = Prisma.DevolucionGetPayload<{
  select: typeof SELECCION_DEVOLUCION;
}>;

export type FilaDetalleDevolucion = Prisma.DevolucionGetPayload<{
  select: typeof SELECCION_DETALLE;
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

  buscar(id: number): Promise<FilaDetalleDevolucion | null> {
    return this.prisma.devolucion.findUnique({ where: { id }, select: SELECCION_DETALLE });
  }
}
