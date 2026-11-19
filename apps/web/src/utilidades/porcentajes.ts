import { DESCUENTO_MAXIMO } from '@almacenity/tipos';

const PATRON_PORCENTAJE = /^\d{1,3}([.,]\d{1,2})?$/;

const FORMATO_PORCENTAJE = new Intl.NumberFormat('es-CO', {
  useGrouping: false,
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

export const MENSAJE_PORCENTAJE_INVALIDO =
  'Escribe un porcentaje entre 0 y 100, con máximo 2 decimales, por ejemplo 15 o 12,5';

export type PorcentajeInterpretado = { valido: true; valor: number | null } | { valido: false };

export function interpretarPorcentaje(texto: string): PorcentajeInterpretado {
  const limpio = texto.trim();
  if (limpio === '') {
    return { valido: true, valor: null };
  }
  if (!PATRON_PORCENTAJE.test(limpio)) {
    return { valido: false };
  }
  const valor = Number(limpio.replace(',', '.'));
  return valor <= DESCUENTO_MAXIMO ? { valido: true, valor } : { valido: false };
}

export function formatearPorcentajeEditable(valor: number | null): string {
  return valor === null ? '' : FORMATO_PORCENTAJE.format(valor);
}

export function formatearPorcentaje(valor: number): string {
  return `${FORMATO_PORCENTAJE.format(valor)} %`;
}
