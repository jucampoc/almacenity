import { useQuery } from '@tanstack/react-query';
import type { EstadoCompraCentral } from '@almacenity/tipos';
import { clavesConfiguracion, obtenerConfiguracionPublica } from '../api/configuracion';

export function useCompraCentral(): EstadoCompraCentral | 'cargando' {
  const consulta = useQuery({
    queryKey: clavesConfiguracion.publica,
    queryFn: obtenerConfiguracionPublica,
    staleTime: 60_000,
  });
  if (consulta.data) {
    return consulta.data.compraCentral ?? 'no_disponible';
  }
  return consulta.isError ? 'no_disponible' : 'cargando';
}
