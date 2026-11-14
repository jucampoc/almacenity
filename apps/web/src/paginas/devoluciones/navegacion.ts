export const RUTA_DEVOLUCIONES = '/devoluciones';

export function rutaDevolucion(id: number, busqueda = ''): string {
  return `${RUTA_DEVOLUCIONES}/${id}${busqueda}`;
}

export function rutaListadoDevoluciones(busqueda = ''): string {
  return `${RUTA_DEVOLUCIONES}${busqueda}`;
}
