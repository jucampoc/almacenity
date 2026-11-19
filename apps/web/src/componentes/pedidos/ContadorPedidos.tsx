import { useQuery } from '@tanstack/react-query';
import { clavesVentas, obtenerResumenPedidos } from '../../api/ventas';
import { puedeVerPedidos } from '../../pedidos/permisos';
import { useSesion } from '../../sesion/useSesion';
import { InsigniaContador } from '../navegacion/InsigniaContador';

const INTERVALO_RESUMEN_MS = 60_000;

export function ContadorPedidos() {
  const { usuario } = useSesion();
  const habilitado = usuario !== null && puedeVerPedidos(usuario);
  const consulta = useQuery({
    queryKey: clavesVentas.resumenPedidos,
    queryFn: obtenerResumenPedidos,
    enabled: habilitado,
    refetchInterval: INTERVALO_RESUMEN_MS,
    refetchOnWindowFocus: true,
  });
  return (
    <InsigniaContador
      total={habilitado ? (consulta.data?.pendientes ?? 0) : 0}
      singular="pedido pendiente"
      plural="pedidos pendientes"
    />
  );
}
