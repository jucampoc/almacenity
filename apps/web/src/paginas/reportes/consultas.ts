import type { FiltroReporteVentas } from '@almacenity/tipos';
import { useQuery } from '@tanstack/react-query';
import {
  clavesReportes,
  obtenerReporteProductos,
  obtenerReporteUtilidad,
  obtenerReporteVentas,
} from '../../api/reportes';

export function useReporteVentas(filtro: FiltroReporteVentas, habilitado: boolean) {
  return useQuery({
    queryKey: clavesReportes.reporteVentas(filtro),
    queryFn: function () {
      return obtenerReporteVentas(filtro);
    },
    enabled: habilitado,
  });
}

export function useReporteUtilidad(filtro: FiltroReporteVentas, habilitado: boolean) {
  return useQuery({
    queryKey: clavesReportes.reporteUtilidad(filtro),
    queryFn: function () {
      return obtenerReporteUtilidad(filtro);
    },
    enabled: habilitado,
  });
}

export function useReporteProductos(filtro: FiltroReporteVentas, habilitado: boolean) {
  return useQuery({
    queryKey: clavesReportes.reporteProductos(filtro),
    queryFn: function () {
      return obtenerReporteProductos(filtro);
    },
    enabled: habilitado,
  });
}
