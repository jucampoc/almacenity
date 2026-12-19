import { useQuery } from '@tanstack/react-query';
import type { EstadoCompraCentral } from '@almacenity/tipos';
import { clavesConfiguracion, obtenerConfiguracionPublica } from '../api/configuracion';

interface ConfiguracionCentral {
  compraCentral: EstadoCompraCentral | 'cargando';
  entradaCentral: string | undefined;
}

export function useConfiguracionCentral(): ConfiguracionCentral {
  const consulta = useQuery({
    queryKey: clavesConfiguracion.publica,
    queryFn: obtenerConfiguracionPublica,
    staleTime: 60_000,
  });
  if (consulta.data) {
    return {
      compraCentral: consulta.data.compraCentral ?? 'no_disponible',
      entradaCentral: consulta.data.entradaCentral,
    };
  }
  return {
    compraCentral: consulta.isError ? 'no_disponible' : 'cargando',
    entradaCentral: undefined,
  };
}

export function useCompraCentral(): EstadoCompraCentral | 'cargando' {
  return useConfiguracionCentral().compraCentral;
}
