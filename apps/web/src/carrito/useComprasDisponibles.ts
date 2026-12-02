import { useQuery } from '@tanstack/react-query';
import { clavesConfiguracion, obtenerConfiguracionPublica } from '../api/configuracion';

export function useComprasDisponibles(): boolean {
  const consulta = useQuery({
    queryKey: clavesConfiguracion.publica,
    queryFn: obtenerConfiguracionPublica,
    staleTime: 60_000,
  });
  return consulta.data?.comprasDisponibles ?? true;
}
