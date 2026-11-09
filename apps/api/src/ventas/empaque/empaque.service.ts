import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  FiltroPedidosPorEmpacar,
  PaginaPedidosPorEmpacar,
  PedidoEmpacado,
  PedidoPorEmpacar,
} from '@almacenity/tipos';
import { VentasRepository } from '../ventas.repository';
import { MENSAJE_PEDIDO_INEXISTENTE } from '../ventas.service';
import {
  EmpaqueRepository,
  type FilaEmpaque,
  type FilaPedidoPorEmpacar,
} from './empaque.repository';

export const POR_PAGINA_EMPAQUE = 20;
export const MENSAJE_PEDIDO_NO_EMPACABLE = 'Solo se pueden empacar pedidos facturados';

function aPedidoPorEmpacar(fila: FilaPedidoPorEmpacar): PedidoPorEmpacar {
  return {
    numero: fila.numero,
    fecha: fila.creadoEn.toISOString(),
    cliente: fila.cliente,
    nota: fila.nota,
    lineas: fila.detalles.map(function (detalle) {
      const producto = detalle.variante.producto;
      return {
        varianteId: detalle.varianteId,
        codigo: producto.codigo,
        nombre: producto.nombre,
        variante: producto.manejaVariantes ? detalle.variante.nombre : null,
        codigoVariante: detalle.variante.codigo,
        cantidad: detalle.cantidad,
        ubicacion: producto.ubicacion,
      };
    }),
  };
}

function aPedidoEmpacado(fila: FilaEmpaque): PedidoEmpacado {
  return {
    numero: fila.numero,
    estado: fila.estado,
    fechaEmpaque: fila.fechaEmpaque ? fila.fechaEmpaque.toISOString() : null,
    empacador: fila.empacador,
  };
}

@Injectable()
export class EmpaqueService {
  constructor(
    private readonly repositorio: EmpaqueRepository,
    private readonly pedidos: VentasRepository,
  ) {}

  async listarPorEmpacar(filtro: FiltroPedidosPorEmpacar): Promise<PaginaPedidosPorEmpacar> {
    const pagina = filtro.pagina ?? 1;
    const porPagina = filtro.porPagina ?? POR_PAGINA_EMPAQUE;
    const [filas, total] = await this.repositorio.listarPorEmpacar({
      saltar: (pagina - 1) * porPagina,
      tomar: porPagina,
    });
    return {
      pedidos: filas.map(aPedidoPorEmpacar),
      total,
      pagina,
      porPagina,
      totalPaginas: Math.ceil(total / porPagina),
    };
  }

  empacarPedido(numero: number, empacadorId: number): Promise<PedidoEmpacado> {
    const repositorio = this.repositorio;
    const pedidos = this.pedidos;
    return pedidos.enTransaccion(async function (tx) {
      const bloqueado = await pedidos.bloquearPedido(tx, numero);
      if (!bloqueado) {
        throw new NotFoundException(MENSAJE_PEDIDO_INEXISTENTE);
      }
      if (bloqueado.estado === 'empacado') {
        return aPedidoEmpacado(await repositorio.buscarEmpaque(tx, bloqueado.id));
      }
      if (bloqueado.estado !== 'facturado') {
        throw new ConflictException(MENSAJE_PEDIDO_NO_EMPACABLE);
      }
      return aPedidoEmpacado(
        await repositorio.marcarEmpacado(tx, bloqueado.id, empacadorId, new Date()),
      );
    });
  }
}
