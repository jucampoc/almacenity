import { useQuery } from '@tanstack/react-query';
import { clavesInventario, obtenerResumenAlertas } from '../../api/inventario';
import { InsigniaContador } from '../navegacion/InsigniaContador';

const INTERVALO_RESUMEN_MS = 60_000;

export function ContadorAlertas() {
  const consulta = useQuery({
    queryKey: clavesInventario.resumenAlertas,
    queryFn: obtenerResumenAlertas,
    refetchInterval: INTERVALO_RESUMEN_MS,
    refetchOnWindowFocus: true,
  });
  return (
    <InsigniaContador
      total={consulta.data?.total ?? 0}
      singular="alerta de stock"
      plural="alertas de stock"
    />
  );
}
