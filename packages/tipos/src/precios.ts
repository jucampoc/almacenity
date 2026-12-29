export const DESCUENTO_MINIMO = 0;
export const DESCUENTO_MAXIMO = 100;

const CENTESIMAS_POR_UNIDAD = 100;
const PUNTOS_TOTALES = 10_000n;

export function aCentesimas(valor: number): number {
  return Math.round(valor * CENTESIMAS_POR_UNIDAD);
}

export function tieneDescuento(porcentaje: number | null | undefined): porcentaje is number {
  return typeof porcentaje === 'number' && aCentesimas(porcentaje) > 0;
}

export function calcularPrecioFinal(
  precioNormal: number,
  porcentaje: number | null | undefined,
): number {
  const centavos = aCentesimas(precioNormal);
  if (!tieneDescuento(porcentaje)) {
    return centavos / CENTESIMAS_POR_UNIDAD;
  }
  const puntos = BigInt(Math.min(aCentesimas(porcentaje), Number(PUNTOS_TOTALES)));
  const numerador = BigInt(centavos) * (PUNTOS_TOTALES - puntos);
  const redondeado = (2n * numerador + PUNTOS_TOTALES) / (2n * PUNTOS_TOTALES);
  return Number(redondeado) / CENTESIMAS_POR_UNIDAD;
}

export function descuentoEfectivo(porcentaje: number | null | undefined): number | null {
  return tieneDescuento(porcentaje) ? aCentesimas(porcentaje) / CENTESIMAS_POR_UNIDAD : null;
}

export interface CondicionesMayoristas {
  descuentoGeneral: number | null;
  precioMayorista: number | null;
}

export function calcularPrecioMayorista(
  precioNormal: number,
  descuentoProducto: number | null | undefined,
  condiciones: CondicionesMayoristas,
): number {
  const mayorista =
    condiciones.precioMayorista ?? calcularPrecioFinal(precioNormal, condiciones.descuentoGeneral);
  return Math.min(mayorista, calcularPrecioFinal(precioNormal, descuentoProducto));
}

export function porcentajeRebajado(precioNormal: number, precio: number): number | null {
  return precioNormal > 0
    ? descuentoEfectivo(((precioNormal - precio) / precioNormal) * 100)
    : null;
}
