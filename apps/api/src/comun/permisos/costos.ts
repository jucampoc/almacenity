import type { Rol } from '@almacenity/tipos';

export const ROLES_CON_COSTOS: readonly Rol[] = ['dueno', 'encargada'];

export function puedeVerCostos(rol: Rol): boolean {
  return ROLES_CON_COSTOS.includes(rol);
}
