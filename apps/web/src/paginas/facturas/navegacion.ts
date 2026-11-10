export const RUTA_FACTURAS = '/facturas';

export function rutaFactura(numero: number, busqueda = ''): string {
  return `${RUTA_FACTURAS}/${numero}${busqueda}`;
}

export function rutaListado(busqueda = ''): string {
  return `${RUTA_FACTURAS}${busqueda}`;
}
