import type {
  Categoria,
  FiltroCatalogo,
  PaginaCatalogo,
  ProductoCatalogoDetalle,
  VarianteCarrito,
} from '@almacenity/tipos';
import { solicitar } from './cliente';

export const RUTA_CATALOGO = '/catalogo';

export const clavesCatalogo = {
  todas: ['catalogo'] as const,
  categorias: ['catalogo', 'categorias'] as const,
  productos: function (filtro: FiltroCatalogo) {
    return ['catalogo', 'productos', filtro] as const;
  },
  producto: function (id: number) {
    return ['catalogo', 'producto', id] as const;
  },
};

export function listarCategoriasCatalogo(): Promise<Categoria[]> {
  return solicitar<Categoria[]>(`${RUTA_CATALOGO}/categorias`);
}

export function consultaCatalogo(filtro: FiltroCatalogo): string {
  const parametros = new URLSearchParams();
  if (filtro.busqueda) {
    parametros.set('busqueda', filtro.busqueda);
  }
  if (filtro.categoriaId !== undefined) {
    parametros.set('categoriaId', String(filtro.categoriaId));
  }
  if (filtro.soloDisponibles) {
    parametros.set('soloDisponibles', 'true');
  }
  if (filtro.pagina !== undefined) {
    parametros.set('pagina', String(filtro.pagina));
  }
  if (filtro.porPagina !== undefined) {
    parametros.set('porPagina', String(filtro.porPagina));
  }
  const texto = parametros.toString();
  return texto ? `?${texto}` : '';
}

export function listarCatalogo(filtro: FiltroCatalogo): Promise<PaginaCatalogo> {
  return solicitar<PaginaCatalogo>(`${RUTA_CATALOGO}/productos${consultaCatalogo(filtro)}`);
}

export function obtenerProductoCatalogo(id: number): Promise<ProductoCatalogoDetalle> {
  return solicitar<ProductoCatalogoDetalle>(`${RUTA_CATALOGO}/productos/${id}`);
}

export function listarVariantesCarrito(ids: number[]): Promise<VarianteCarrito[]> {
  return solicitar<VarianteCarrito[]>(`${RUTA_CATALOGO}/variantes?ids=${ids.join(',')}`);
}
