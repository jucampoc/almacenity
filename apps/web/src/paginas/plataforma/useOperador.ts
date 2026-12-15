import { useOutletContext } from 'react-router';
import type { EstadoSesionOperador } from '@almacenity/tipos';

export function useOperador(): EstadoSesionOperador {
  return useOutletContext<EstadoSesionOperador>();
}
