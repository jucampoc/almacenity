import type { FiltroReporteVentas, ReporteVentas } from '@almacenity/tipos';
import { solicitar } from './cliente';

const RUTA_REPORTE_VENTAS = '/reportes/ventas';

export const clavesReportes = {
  todas: ['reportes'] as const,
  ventas: ['reportes', 'ventas'] as const,
  reporteVentas: function (filtro: FiltroReporteVentas) {
    return ['reportes', 'ventas', filtro.desde, filtro.hasta] as const;
  },
};

export function obtenerReporteVentas(filtro: FiltroReporteVentas): Promise<ReporteVentas> {
  const parametros = new URLSearchParams({ desde: filtro.desde, hasta: filtro.hasta });
  return solicitar<ReporteVentas>(`${RUTA_REPORTE_VENTAS}?${parametros.toString()}`);
}
