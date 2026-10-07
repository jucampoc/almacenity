const FORMATO_PESOS_ENTEROS = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const FORMATO_PESOS_DECIMALES = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

const FORMATO_FECHA = new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium' });

export function formatearPesos(valor: number): string {
  return Number.isInteger(valor)
    ? FORMATO_PESOS_ENTEROS.format(valor)
    : FORMATO_PESOS_DECIMALES.format(valor);
}

export function formatearFecha(fecha: string | Date): string {
  return FORMATO_FECHA.format(new Date(fecha));
}
