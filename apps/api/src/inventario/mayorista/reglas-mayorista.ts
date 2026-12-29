import { timingSafeEqual } from 'node:crypto';
import { esCodigoMayorista } from '@almacenity/tipos';
import type { CatalogoMayorista } from '../../generated/prisma/client';

export const MENSAJE_MAYORISTA_NO_DISPONIBLE =
  'Este enlace no está disponible. Pide uno nuevo a la bodega.';

const PESOS = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

export interface ReglaMayorista {
  descuentoGeneral: number | null;
  compraMinima: number | null;
}

export function aNumero(valor: { toString(): string } | null): number | null {
  return valor === null ? null : Number(valor);
}

export function aReglaMayorista(
  catalogo: Pick<CatalogoMayorista, 'descuentoPorcentaje' | 'compraMinima'> | null,
): ReglaMayorista {
  return {
    descuentoGeneral: aNumero(catalogo?.descuentoPorcentaje ?? null),
    compraMinima: aNumero(catalogo?.compraMinima ?? null),
  };
}

export function reglaPorCodigo(
  catalogo: CatalogoMayorista | null,
  codigo: string,
): ReglaMayorista | null {
  if (!catalogo?.activo || !esCodigoMayorista(codigo)) {
    return null;
  }
  return timingSafeEqual(Buffer.from(catalogo.codigo), Buffer.from(codigo))
    ? aReglaMayorista(catalogo)
    : null;
}

export function mensajeCompraMinima(minimo: number): string {
  return `La compra mínima del catálogo mayorista es de ${PESOS.format(minimo)}`;
}
