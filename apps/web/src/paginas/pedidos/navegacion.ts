export interface EstadoDesdeMisPedidos {
  busquedaMisPedidos: string;
}

export const RUTA_MIS_PEDIDOS = '/mis-pedidos';
export const RUTA_PEDIDOS = '/pedidos';
export const PARAMETRO_ESTADO = 'estado';

export function rutaMiPedido(numero: number): string {
  return `${RUTA_MIS_PEDIDOS}/${numero}`;
}

export function leerBusquedaMisPedidos(estado: unknown): string {
  if (estado === null || typeof estado !== 'object') {
    return '';
  }
  const busqueda = (estado as Record<string, unknown>).busquedaMisPedidos;
  return typeof busqueda === 'string' ? busqueda : '';
}

export function rutaPedido(numero: number, busqueda = ''): string {
  return `${RUTA_PEDIDOS}/${numero}${busqueda}`;
}

export function rutaListadoPedidos(busqueda = ''): string {
  return `${RUTA_PEDIDOS}${busqueda}`;
}
