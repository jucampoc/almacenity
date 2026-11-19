export const MARGEN_POPOVER = 16;
export const SEPARACION_POPOVER = 8;
export const ANCHO_MINIMO_ANCLADO = 480;

export interface Rectangulo {
  top: number;
  bottom: number;
  left: number;
  width: number;
}

export interface Medidas {
  ancho: number;
  alto: number;
}

export type PosicionPopover =
  { modo: 'centrado' } | { modo: 'debajo' | 'encima'; izquierda: number; arriba: number };

function limitar(valor: number, minimo: number, maximo: number): number {
  return Math.min(Math.max(valor, minimo), Math.max(minimo, maximo));
}

export function calcularPosicionPopover(
  disparador: Rectangulo,
  panel: Medidas,
  ventana: Medidas,
): PosicionPopover {
  if (ventana.ancho < ANCHO_MINIMO_ANCLADO || panel.ancho + 2 * MARGEN_POPOVER > ventana.ancho) {
    return { modo: 'centrado' };
  }
  const izquierda = limitar(
    disparador.left + disparador.width / 2 - panel.ancho / 2,
    MARGEN_POPOVER,
    ventana.ancho - panel.ancho - MARGEN_POPOVER,
  );
  const debajo = disparador.bottom + SEPARACION_POPOVER;
  const encima = disparador.top - SEPARACION_POPOVER - panel.alto;
  const cabeDebajo = debajo + panel.alto <= ventana.alto - MARGEN_POPOVER;
  if (!cabeDebajo && encima >= MARGEN_POPOVER) {
    return { modo: 'encima', izquierda, arriba: encima };
  }
  return {
    modo: 'debajo',
    izquierda,
    arriba: limitar(debajo, MARGEN_POPOVER, ventana.alto - panel.alto - MARGEN_POPOVER),
  };
}
