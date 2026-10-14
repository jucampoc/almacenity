import type { Permiso } from '@almacenity/tipos';
import { useSesion } from './useSesion';

export function useTienePermiso(permiso: Permiso): boolean {
  const { usuario } = useSesion();
  return usuario?.permisos.includes(permiso) ?? false;
}
