import { Injectable } from '@nestjs/common';
import { EstadoPedido, type Prisma } from '../../generated/prisma/client';
import type { Transaccion } from '../../inventario/movimientos/movimientos.repository';
import { PrismaService } from '../../prisma/prisma.service';
import { empresaExigida } from '../../comun/contexto/contexto-peticion';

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
      empacada: true,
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

const SELECCION_EMPAQUE = {
  numero: true,
  estado: true,
  fechaEmpaque: true,
  empacador: { select: { id: true, nombre: true } },
} satisfies Prisma.PedidoSelect;

export type FilaEmpaque = Prisma.PedidoGetPayload<{ select: typeof SELECCION_EMPAQUE }>;

export interface LineaPendiente {
  varianteId: number;
  variante: { nombre: string; producto: { nombre: string; manejaVariantes: boolean } };
}

export interface ConsultaPedidosPorEmpacar {
  saltar: number;
  tomar: number;
}

@Injectable()
export class EmpaqueRepository {
  constructor(private readonly prisma: PrismaService) {}

  listarPorEmpacar(consulta: ConsultaPedidosPorEmpacar): Promise<[FilaPedidoPorEmpacar[], number]> {
    const where: Prisma.PedidoWhereInput = {
      empresaId: empresaExigida(),
      estado: EstadoPedido.facturado,
    };
    return this.prisma.enEmpresaPorLotes(function (cliente) {
      return [
        cliente.pedido.findMany({
          where,
          select: SELECCION_POR_EMPACAR,
          orderBy: [{ creadoEn: 'asc' }, { numero: 'asc' }],
          skip: consulta.saltar,
          take: consulta.tomar,
        }),
        cliente.pedido.count({ where }),
      ];
    });
  }

  buscarPorNumero(
    numero: number,
  ): Promise<(FilaPedidoPorEmpacar & { estado: EstadoPedido }) | null> {
    return this.prisma.enEmpresa(function (tx) {
      return tx.pedido.findUnique({
        where: { empresaId_numero: { empresaId: empresaExigida(), numero } },
        select: { ...SELECCION_POR_EMPACAR, estado: true },
      });
    });
  }

  buscarPorEmpacar(tx: Transaccion, id: number): Promise<FilaPedidoPorEmpacar> {
    return tx.pedido.findUniqueOrThrow({
      where: { id, empresaId: empresaExigida() },
      select: SELECCION_POR_EMPACAR,
    });
  }

  async marcarLinea(
    tx: Transaccion,
    pedidoId: number,
    varianteId: number,
    cambio: { empacada: boolean; empacadaPorId: number | null; fechaEmpacada: Date | null },
  ): Promise<boolean> {
    const resultado = await tx.pedidoDetalle.updateMany({
      where: { empresaId: empresaExigida(), pedidoId, varianteId },
      data: cambio,
    });
    return resultado.count > 0;
  }

  listarLineasPendientes(tx: Transaccion, pedidoId: number): Promise<LineaPendiente[]> {
    return tx.pedidoDetalle.findMany({
      where: { empresaId: empresaExigida(), pedidoId, empacada: false },
      orderBy: { id: 'asc' },
      select: {
        varianteId: true,
        variante: {
          select: { nombre: true, producto: { select: { nombre: true, manejaVariantes: true } } },
        },
      },
    });
  }

  buscarEmpaque(tx: Transaccion, id: number): Promise<FilaEmpaque> {
    return tx.pedido.findUniqueOrThrow({
      where: { id, empresaId: empresaExigida() },
      select: SELECCION_EMPAQUE,
    });
  }

  marcarEmpacado(
    tx: Transaccion,
    id: number,
    empacadorId: number,
    fecha: Date,
  ): Promise<FilaEmpaque> {
    return tx.pedido.update({
      where: { id, empresaId: empresaExigida() },
      data: { estado: EstadoPedido.empacado, empacadorId, fechaEmpaque: fecha },
      select: SELECCION_EMPAQUE,
    });
  }
}
