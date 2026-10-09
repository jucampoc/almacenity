import { Prisma } from '../../generated/prisma/client';

const DECIMALES_COSTO = 2;

export function calcularCostoPromedio(
  stockActual: number,
  costoPromedio: Prisma.Decimal,
  cantidad: number,
  costoUnitario: Prisma.Decimal,
): Prisma.Decimal {
  if (stockActual <= 0) {
    return costoUnitario.toDecimalPlaces(DECIMALES_COSTO, Prisma.Decimal.ROUND_HALF_UP);
  }
  const valorExistente = costoPromedio.times(stockActual);
  const valorEntrada = costoUnitario.times(cantidad);
  return valorExistente
    .plus(valorEntrada)
    .dividedBy(stockActual + cantidad)
    .toDecimalPlaces(DECIMALES_COSTO, Prisma.Decimal.ROUND_HALF_UP);
}
