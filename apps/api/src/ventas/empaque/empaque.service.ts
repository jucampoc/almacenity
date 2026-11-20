import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  ErrorLineasSinEmpacar,
  FiltroPedidosPorEmpacar,
  LineaPendienteEmpaque,
  PaginaPedidosPorEmpacar,
  PedidoEmpacado,
  PedidoPorEmpacar,
  SolicitudMarcarLineaEmpaque,
} from '@almacenity/tipos';
import { VentasRepository } from '../ventas.repository';
import { MENSAJE_PEDIDO_INEXISTENTE } from '../ventas.service';
import {
  EmpaqueRepository,
  type FilaEmpaque,
  type FilaPedidoPorEmpacar,
  type LineaPendiente,
} from './empaque.repository';

export const POR_PAGINA_EMPAQUE = 20;
export const MENSAJE_PEDIDO_NO_EMPACABLE = 'Solo se pueden empacar pedidos facturados';
export const MENSAJE_LINEA_AJENA = 'El producto no pertenece a este pedido';
export const MENSAJE_LINEA_NO_EDITABLE =
  'Solo se puede marcar el empaque de productos en pedidos listos para empacar';
export const MENSAJE_LINEAS_SIN_EMPACAR = 'Faltan productos por empacar';
export const MENSAJE_FUERA_DE_COLA = 'El pedido no está en la cola de empaque';

function aLineaPendiente(linea: LineaPendiente): LineaPendienteEmpaque {
  const producto = linea.variante.producto;
  return {
    varianteId: linea.varianteId,
    nombre: producto.manejaVariantes
      ? `${producto.nombre} (${linea.variante.nombre})`
      : producto.nombre,
  };
}

export class LineasSinEmpacarException extends ConflictException {
  constructor(readonly lineas: LineaPendienteEmpaque[]) {
    const cuerpo: ErrorLineasSinEmpacar = {
      statusCode: 409,
      message: MENSAJE_LINEAS_SIN_EMPACAR,
      error: 'Conflict',
      lineas,
    };
    super(cuerpo);
  }
}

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
        empacada: detalle.empacada,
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

  async obtenerPorEmpacar(numero: number): Promise<PedidoPorEmpacar> {
    const fila = await this.repositorio.buscarPorNumero(numero);
    if (!fila) {
      throw new NotFoundException(MENSAJE_PEDIDO_INEXISTENTE);
    }
    if (fila.estado !== 'facturado') {
      throw new NotFoundException(MENSAJE_FUERA_DE_COLA);
    }
    return aPedidoPorEmpacar(fila);
  }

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
      const pendientes = await repositorio.listarLineasPendientes(tx, bloqueado.id);
      if (pendientes.length > 0) {
        throw new LineasSinEmpacarException(pendientes.map(aLineaPendiente));
      }
      return aPedidoEmpacado(
        await repositorio.marcarEmpacado(tx, bloqueado.id, empacadorId, new Date()),
      );
    });
  }

  marcarLinea(
    numero: number,
    varianteId: number,
    solicitud: SolicitudMarcarLineaEmpaque,
    empacadorId: number,
  ): Promise<PedidoPorEmpacar> {
    const repositorio = this.repositorio;
    const pedidos = this.pedidos;
    return pedidos.enTransaccion(async function (tx) {
      const bloqueado = await pedidos.bloquearPedido(tx, numero);
      if (!bloqueado) {
        throw new NotFoundException(MENSAJE_PEDIDO_INEXISTENTE);
      }
      if (bloqueado.estado !== 'facturado') {
        throw new ConflictException(MENSAJE_LINEA_NO_EDITABLE);
      }
      const actualizada = await repositorio.marcarLinea(
        tx,
        bloqueado.id,
        varianteId,
        solicitud.empacada
          ? { empacada: true, empacadaPorId: empacadorId, fechaEmpacada: new Date() }
          : { empacada: false, empacadaPorId: null, fechaEmpacada: null },
      );
      if (!actualizada) {
        throw new NotFoundException(MENSAJE_LINEA_AJENA);
      }
      return aPedidoPorEmpacar(await repositorio.buscarPorEmpacar(tx, bloqueado.id));
    });
  }
}
