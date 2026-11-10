export interface EstadoDesdeFacturas {
  busquedaFacturas: string;
}

export const RUTA_FACTURAS = '/facturas';

export function rutaFactura(numero: number): string {
  return `${RUTA_FACTURAS}/${numero}`;
}

export function leerBusquedaFacturas(estado: unknown): string {
  if (estado === null || typeof estado !== 'object') {
    return '';
  }
  const busqueda = (estado as Record<string, unknown>).busquedaFacturas;
  return typeof busqueda === 'string' && busqueda.startsWith('?') ? busqueda : '';
}
