export const RUTA_MAYORISTA = '/mayorista';

const PATRON_CODIGO_MAYORISTA = /^[0-9a-f]{32}$/;

export function esCodigoMayorista(valor: string): boolean {
  return PATRON_CODIGO_MAYORISTA.test(valor);
}

export interface CatalogoMayoristaPublico {
  compraMinima: number | null;
}

export interface SolicitudCatalogoMayorista {
  activo: boolean;
  descuentoPorcentaje: number | null;
  compraMinima: number | null;
}

export interface ConfiguracionMayorista extends SolicitudCatalogoMayorista {
  codigo: string | null;
  productosConPrecio: number;
}

export interface PrecioMayoristaProducto {
  precioMayorista: number | null;
  descuentoGeneral: number | null;
}

export interface SolicitudPrecioMayorista {
  precioMayorista: number | null;
}
