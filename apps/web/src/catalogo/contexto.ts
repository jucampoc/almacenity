import type {
  Categoria,
  FiltroCatalogo,
  PaginaCatalogo,
  ProductoCatalogoDetalle,
} from '@almacenity/tipos';
import { createContext, useContext } from 'react';
import { listarCatalogo, listarCategoriasCatalogo, obtenerProductoCatalogo } from '../api/catalogo';

export interface ValorCatalogo {
  base: string;
  codigoMayorista: string | null;
  compraMinima: number | null;
  listarCategorias: () => Promise<Categoria[]>;
  listarProductos: (filtro: FiltroCatalogo) => Promise<PaginaCatalogo>;
  obtenerProducto: (id: number) => Promise<ProductoCatalogoDetalle>;
}

export const ContextoCatalogo = createContext<ValorCatalogo>({
  base: '/catalogo',
  codigoMayorista: null,
  compraMinima: null,
  listarCategorias: listarCategoriasCatalogo,
  listarProductos: listarCatalogo,
  obtenerProducto: obtenerProductoCatalogo,
});

export function useCatalogo(): ValorCatalogo {
  return useContext(ContextoCatalogo);
}
