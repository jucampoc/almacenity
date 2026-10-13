import { Injectable } from '@nestjs/common';
import { Origen, Prisma } from '../generated/prisma/client';
import type { Transaccion } from '../inventario/movimientos/movimientos.repository';
import { PrismaService } from '../prisma/prisma.service';

const OPCIONES_TRANSACCION = { maxWait: 10000, timeout: 15000 };

const INCLUSION_PEDIDO = {
  detalles: {
    orderBy: { id: 'asc' },
    select: {
      varianteId: true,
      cantidad: true,
      precioUnitario: true,
      variante: {
        select: {
          nombre: true,
          producto: { select: { codigo: true, nombre: true, manejaVariantes: true } },
        },
      },
    },
  },
} satisfies Prisma.PedidoInclude;

export type PedidoConDetalles = Prisma.PedidoGetPayload<{ include: typeof INCLUSION_PEDIDO }>;

export interface ClienteDeUsuario {
  id: number;
  activo: boolean;
}

export interface PrecioProducto {
  productoId: number;
  precio: Prisma.Decimal;
  vigenteDesde: Date;
}

export interface DetalleNuevo {
  varianteId: number;
  cantidad: number;
  precioUnitario: Prisma.Decimal;
  costoUnitario: Prisma.Decimal;
}

export interface DatosPedidoNuevo {
  clienteId: number;
  creadoPorId: number;
  total: Prisma.Decimal;
  nota: string | null;
  claveIdempotencia: string;
  origen: Origen;
  detalles: DetalleNuevo[];
}

@Injectable()
export class VentasRepository {
  constructor(private readonly prisma: PrismaService) {}

  enTransaccion<T>(operacion: (tx: Transaccion) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(operacion, OPCIONES_TRANSACCION);
  }

  buscarClienteDeUsuario(
    usuarioId: number,
    tx: Transaccion = this.prisma,
  ): Promise<ClienteDeUsuario | null> {
    return tx.cliente.findUnique({ where: { usuarioId }, select: { id: true, activo: true } });
  }

  async bloquearClave(tx: Transaccion, clave: string): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${clave}, 0))`;
  }

  buscarPedidoPorClave(
    claveIdempotencia: string,
    tx: Transaccion = this.prisma,
  ): Promise<PedidoConDetalles | null> {
    return tx.pedido.findUnique({ where: { claveIdempotencia }, include: INCLUSION_PEDIDO });
  }

  buscarPreciosVigentes(
    tx: Transaccion,
    productoIds: number[],
    ahora: Date,
  ): Promise<PrecioProducto[]> {
    return tx.precio.findMany({
      where: { productoId: { in: productoIds }, vigenteDesde: { lte: ahora } },
      select: { productoId: true, precio: true, vigenteDesde: true },
    });
  }

  crearPedido(tx: Transaccion, datos: DatosPedidoNuevo): Promise<PedidoConDetalles> {
    return tx.pedido.create({
      data: {
        clienteId: datos.clienteId,
        creadoPorId: datos.creadoPorId,
        total: datos.total,
        nota: datos.nota,
        claveIdempotencia: datos.claveIdempotencia,
        origen: datos.origen,
        detalles: { create: datos.detalles },
      },
      include: INCLUSION_PEDIDO,
    });
  }
}
