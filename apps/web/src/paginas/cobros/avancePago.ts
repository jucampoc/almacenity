const FORMATO_PORCENTAJE = new Intl.NumberFormat('es-CO', {
  useGrouping: false,
  minimumFractionDigits: 0,
  maximumFractionDigits: 1,
});

export function porcentajePagado(abonado: number, total: number): number {
  return total > 0 ? (abonado / total) * 100 : 0;
}

export function anchoBarraPagada(porcentaje: number): number {
  return Math.min(100, Math.max(0, porcentaje));
}

export function formatearPorcentajePagado(porcentaje: number): string {
  return `${FORMATO_PORCENTAJE.format(Math.trunc(porcentaje * 10) / 10)} %`;
}
