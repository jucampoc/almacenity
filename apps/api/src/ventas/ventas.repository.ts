import { Injectable } from '@nestjs/common';
import { EstadoPedido, Origen, Prisma } from '../generated/prisma/client';
import type { Transaccion } from '../inventario/movimientos/movimientos.repository';
import { PrismaService } from '../prisma/prisma.service';
import { SELECCION_CLIENTE } from './clientes/clientes.repository';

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

const INCLUSION_CREACION = {
  ...INCLUSION_PEDIDO,
  cliente: { select: SELECCION_CLIENTE },
} satisfies Prisma.PedidoInclude;

export type PedidoCreado = Prisma.PedidoGetPayload<{ include: typeof INCLUSION_CREACION }>;

const INCLUSION_DETALLE = {
  ...INCLUSION_PEDIDO,
  factura: {
    select: {
      numero: true,
      fecha: true,
      formaPago: true,
      fechaVencimiento: true,
      total: true,
      saldo: true,
      estado: true,
    },
  },
} satisfies Prisma.PedidoInclude;

export type PedidoConFactura = Prisma.PedidoGetPayload<{ include: typeof INCLUSION_DETALLE }>;

const SELECCION_RESUMEN = {
  id: true,
  numero: true,
  creadoEn: true,
  estado: true,
  total: true,
  _count: { select: { detalles: true } },
} satisfies Prisma.PedidoSelect;

export type PedidoResumido = Prisma.PedidoGetPayload<{ select: typeof SELECCION_RESUMEN }>;

export interface ConsultaMisPedidos {
  clienteId: number;
  estado?: EstadoPedido;
  saltar: number;
  tomar: number;
}

export interface UnidadesPedido {
  pedidoId: number;
  unidades: number;
}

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

  buscarClientePorId(id: number, tx: Transaccion): Promise<ClienteDeUsuario | null> {
    return tx.cliente.findUnique({ where: { id }, select: { id: true, activo: true } });
  }

  buscarPedidoPorClave(
    claveIdempotencia: string,
    tx: Transaccion = this.prisma,
  ): Promise<PedidoCreado | null> {
    return tx.pedido.findUnique({ where: { claveIdempotencia }, include: INCLUSION_CREACION });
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

  crearPedido(tx: Transaccion, datos: DatosPedidoNuevo): Promise<PedidoCreado> {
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
      include: INCLUSION_CREACION,
    });
  }

  listarPedidosCliente(consulta: ConsultaMisPedidos): Promise<[PedidoResumido[], number]> {
    const where: Prisma.PedidoWhereInput = {
      clienteId: consulta.clienteId,
      estado: consulta.estado,
    };
    return this.prisma.$transaction([
      this.prisma.pedido.findMany({
        where,
        select: SELECCION_RESUMEN,
        orderBy: [{ creadoEn: 'desc' }, { numero: 'desc' }],
        skip: consulta.saltar,
        take: consulta.tomar,
      }),
      this.prisma.pedido.count({ where }),
    ]);
  }

  async sumarUnidades(pedidoIds: number[]): Promise<UnidadesPedido[]> {
    const grupos = await this.prisma.pedidoDetalle.groupBy({
      by: ['pedidoId'],
      where: { pedidoId: { in: pedidoIds } },
      _sum: { cantidad: true },
    });
    return grupos.map(function (grupo) {
      return { pedidoId: grupo.pedidoId, unidades: grupo._sum.cantidad ?? 0 };
    });
  }

  buscarPedidoCliente(numero: number, clienteId: number): Promise<PedidoConFactura | null> {
    return this.prisma.pedido.findFirst({
      where: { numero, clienteId },
      include: INCLUSION_DETALLE,
    });
  }
}
