import type { Permiso } from '@almacenity/tipos';

export function tienePermiso(permisos: readonly string[], permiso: Permiso): boolean {
  return permisos.includes(permiso);
}

export function puedeVerCostos(permisos: readonly string[]): boolean {
  return tienePermiso(permisos, 'costos.ver');
}
