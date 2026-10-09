import type { FotoProducto } from '@almacenity/tipos';
import type { ProductoFoto } from '../generated/prisma/client';

export function aFoto(foto: ProductoFoto): FotoProducto {
  return {
    id: foto.id,
    url: foto.url,
    urlMiniatura: foto.urlMiniatura,
    principal: foto.principal,
    varianteId: foto.varianteId,
  };
}
