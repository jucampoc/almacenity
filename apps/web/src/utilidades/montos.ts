const PATRON_MONTO = /^(\d{1,3}(\.\d{3})+|\d+)(,\d{1,2})?$/;

const FORMATO_EDITABLE = new Intl.NumberFormat('es-CO', {
  useGrouping: true,
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

export function interpretarMonto(texto: string): number | null {
  const limpio = texto.trim();
  if (!PATRON_MONTO.test(limpio)) {
    return null;
  }
  return Number(limpio.replace(/\./g, '').replace(',', '.'));
}

export function formatearMontoEditable(valor: number): string {
  return FORMATO_EDITABLE.format(valor);
}
