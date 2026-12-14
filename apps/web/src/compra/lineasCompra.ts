import type { LineaTraspasoCompra, VarianteCarrito } from '@almacenity/tipos';
import { aCentavos } from '../carrito/lineas';

export interface LineaCompra {
  variante: VarianteCarrito;
  solicitada: number;
  cantidad: number;
}

export function lineasDeCompra(
  lineas: LineaTraspasoCompra[],
  variantes: VarianteCarrito[],
): LineaCompra[] {
  const porId = new Map(
    variantes.map(function (variante) {
      return [variante.varianteId, variante];
    }),
  );
  const resultado: LineaCompra[] = [];
  for (const linea of lineas) {
    const variante = porId.get(linea.varianteId);
    if (variante) {
      resultado.push({
        variante,
        solicitada: linea.cantidad,
        cantidad: Math.min(linea.cantidad, variante.disponible),
      });
    }
  }
  return resultado;
}

export function totalDeCompra(lineas: LineaCompra[]): number {
  return (
    lineas.reduce(function (suma, linea) {
      return suma + aCentavos(linea.variante.precio) * linea.cantidad;
    }, 0) / 100
  );
}
