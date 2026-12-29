import type {
  CatalogoMayoristaPublico,
  Categoria,
  ConfiguracionMayorista,
  FiltroCatalogo,
  PaginaCatalogo,
  PrecioMayoristaProducto,
  ProductoCatalogoDetalle,
  SolicitudCatalogoMayorista,
  VarianteCarrito,
} from '@almacenity/tipos';
import { consultaCatalogo, RUTA_CATALOGO } from './catalogo';
import { solicitar } from './cliente';

const RUTA_CONFIGURACION = '/inventario/catalogo-mayorista';

export const clavesMayorista = {
  publico: function (codigo: string) {
    return ['catalogo', 'mayorista', codigo] as const;
  },
  configuracion: ['inventario', 'catalogo-mayorista'] as const,
  producto: function (id: number) {
    return ['inventario', 'catalogo-mayorista', 'producto', id] as const;
  },
};

function rutaPublica(codigo: string): string {
  return `${RUTA_CATALOGO}/mayorista/${encodeURIComponent(codigo)}`;
}

export function obtenerCatalogoMayorista(codigo: string): Promise<CatalogoMayoristaPublico> {
  return solicitar<CatalogoMayoristaPublico>(rutaPublica(codigo));
}

export function listarCategoriasMayorista(codigo: string): Promise<Categoria[]> {
  return solicitar<Categoria[]>(`${rutaPublica(codigo)}/categorias`);
}

export function listarProductosMayorista(
  codigo: string,
  filtro: FiltroCatalogo,
): Promise<PaginaCatalogo> {
  return solicitar<PaginaCatalogo>(`${rutaPublica(codigo)}/productos${consultaCatalogo(filtro)}`);
}

export function obtenerProductoMayorista(
  codigo: string,
  id: number,
): Promise<ProductoCatalogoDetalle> {
  return solicitar<ProductoCatalogoDetalle>(`${rutaPublica(codigo)}/productos/${id}`);
}

export function listarVariantesMayorista(
  codigo: string,
  ids: number[],
): Promise<VarianteCarrito[]> {
  return solicitar<VarianteCarrito[]>(`${rutaPublica(codigo)}/variantes?ids=${ids.join(',')}`);
}

export function obtenerConfiguracionMayorista(): Promise<ConfiguracionMayorista> {
  return solicitar<ConfiguracionMayorista>(RUTA_CONFIGURACION);
}

export function guardarConfiguracionMayorista(
  cuerpo: SolicitudCatalogoMayorista,
): Promise<ConfiguracionMayorista> {
  return solicitar<ConfiguracionMayorista>(RUTA_CONFIGURACION, { metodo: 'PUT', cuerpo });
}

export function renovarEnlaceMayorista(): Promise<ConfiguracionMayorista> {
  return solicitar<ConfiguracionMayorista>(`${RUTA_CONFIGURACION}/enlace`, { metodo: 'POST' });
}

export function obtenerPrecioMayorista(id: number): Promise<PrecioMayoristaProducto> {
  return solicitar<PrecioMayoristaProducto>(`${RUTA_CONFIGURACION}/productos/${id}`);
}

export function guardarPrecioMayorista(
  id: number,
  precioMayorista: number | null,
): Promise<PrecioMayoristaProducto> {
  return solicitar<PrecioMayoristaProducto>(`${RUTA_CONFIGURACION}/productos/${id}`, {
    metodo: 'PUT',
    cuerpo: { precioMayorista },
  });
}
