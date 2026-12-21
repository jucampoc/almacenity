import type { Categoria, FotoPrincipal } from './inventario.js';

export interface VarianteCatalogo {
  id: number;
  nombre: string | null;
  codigo: string | null;
  disponible: number;
}

export interface ProductoCatalogo {
  id: number;
  codigo: string;
  nombre: string;
  categoria: Categoria;
  precio: number;
  precioNormal: number;
  descuentoPorcentaje: number | null;
  fotoPrincipal: FotoPrincipal | null;
  disponible: number;
  agotado: boolean;
  varianteId: number | null;
}

export interface FotoCatalogo {
  url: string;
  urlMiniatura: string;
  varianteId: number | null;
}

export interface ProductoCatalogoDetalle extends ProductoCatalogo {
  descripcion: string | null;
  fotos: FotoCatalogo[];
  variantes: VarianteCatalogo[];
}

export interface FiltroCatalogo {
  busqueda?: string;
  categoriaId?: number;
  soloDisponibles?: boolean;
  pagina?: number;
  porPagina?: number;
}

export interface PaginaCatalogo {
  productos: ProductoCatalogo[];
  total: number;
  pagina: number;
  porPagina: number;
  totalPaginas: number;
}

export interface VarianteCarrito {
  varianteId: number;
  productoId: number;
  codigo: string;
  nombre: string;
  variante: string | null;
  codigoVariante: string | null;
  precio: number;
  precioNormal: number;
  descuentoPorcentaje: number | null;
  disponible: number;
  fotoMiniatura: string | null;
}

export type EstadoCompraCentral = 'no_configurada' | 'disponible' | 'no_disponible';

export interface ConfiguracionPublica {
  whatsappBodega: string | null;
  comprasDisponibles: boolean;
  compraCentral: EstadoCompraCentral;
  entradaCentral?: string;
}

export type AmbitoAcceso = 'central' | 'plataforma' | 'otro';

export interface AccesoDelHost {
  ambito: AmbitoAcceso;
}
