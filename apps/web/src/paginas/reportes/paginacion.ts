export const FILAS_POR_PAGINA = 10;

export function totalPaginas(filas: number): number {
  return Math.max(1, Math.ceil(filas / FILAS_POR_PAGINA));
}

export function filasDePagina<T>(filas: readonly T[], pagina: number): T[] {
  const inicio = (pagina - 1) * FILAS_POR_PAGINA;
  return filas.slice(inicio, inicio + FILAS_POR_PAGINA);
}
