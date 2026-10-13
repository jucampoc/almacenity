import type { PedidoCliente } from '@almacenity/tipos';

export interface EstadoPedidoRecibido {
  pedido: PedidoCliente;
}

export function rutaPedidoRecibido(numero: number): string {
  return `/catalogo/pedido/${numero}`;
}

export function leerPedidoRecibido(estado: unknown): PedidoCliente | null {
  if (estado === null || typeof estado !== 'object') {
    return null;
  }
  const pedido = (estado as Record<string, unknown>).pedido;
  if (pedido === null || typeof pedido !== 'object') {
    return null;
  }
  const valores = pedido as Record<string, unknown>;
  if (
    typeof valores.numero !== 'number' ||
    typeof valores.total !== 'number' ||
    !Array.isArray(valores.lineas)
  ) {
    return null;
  }
  return pedido as PedidoCliente;
}
