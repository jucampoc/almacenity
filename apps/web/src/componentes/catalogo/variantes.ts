import type { ProductoCatalogoDetalle } from '@almacenity/tipos';

export function manejaVariantes(producto: ProductoCatalogoDetalle): boolean {
  return producto.variantes.length > 0 && producto.variantes[0].nombre !== null;
}

export function varianteInicial(producto: ProductoCatalogoDetalle): number | null {
  if (!manejaVariantes(producto)) {
    return null;
  }
  const disponible = producto.variantes.find(function (variante) {
    return variante.disponible > 0;
  });
  return disponible ? disponible.id : null;
}
