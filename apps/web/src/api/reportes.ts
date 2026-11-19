import type {
  FiltroReporteVentas,
  ReporteProductos,
  ReporteUtilidad,
  ReporteVentas,
} from '@almacenity/tipos';
import { solicitar } from './cliente';

const RUTA_REPORTE_VENTAS = '/reportes/ventas';
const RUTA_REPORTE_UTILIDAD = '/reportes/utilidad';
const RUTA_REPORTE_PRODUCTOS = '/reportes/productos';

export const clavesReportes = {
  todas: ['reportes'] as const,
  ventas: ['reportes', 'ventas'] as const,
  reporteVentas: function (filtro: FiltroReporteVentas) {
    return ['reportes', 'ventas', filtro.desde, filtro.hasta] as const;
  },
  utilidad: ['reportes', 'utilidad'] as const,
  reporteUtilidad: function (filtro: FiltroReporteVentas) {
    return ['reportes', 'utilidad', filtro.desde, filtro.hasta] as const;
  },
  productos: ['reportes', 'productos'] as const,
  reporteProductos: function (filtro: FiltroReporteVentas) {
    return ['reportes', 'productos', filtro.desde, filtro.hasta] as const;
  },
};

export function obtenerReporteVentas(filtro: FiltroReporteVentas): Promise<ReporteVentas> {
  const parametros = new URLSearchParams({ desde: filtro.desde, hasta: filtro.hasta });
  return solicitar<ReporteVentas>(`${RUTA_REPORTE_VENTAS}?${parametros.toString()}`);
}

export function obtenerReporteUtilidad(filtro: FiltroReporteVentas): Promise<ReporteUtilidad> {
  const parametros = new URLSearchParams({ desde: filtro.desde, hasta: filtro.hasta });
  return solicitar<ReporteUtilidad>(`${RUTA_REPORTE_UTILIDAD}?${parametros.toString()}`);
}

export function obtenerReporteProductos(filtro: FiltroReporteVentas): Promise<ReporteProductos> {
  const parametros = new URLSearchParams({ desde: filtro.desde, hasta: filtro.hasta });
  return solicitar<ReporteProductos>(`${RUTA_REPORTE_PRODUCTOS}?${parametros.toString()}`);
}
