import type { ClaseUsuario, PerfilUsuario } from '@almacenity/tipos';

export const ETIQUETAS_CLASE: Record<ClaseUsuario, string> = {
  desarrollador: 'Desarrollador',
  dueno: 'Dueño',
  empleado: 'Empleado',
  cliente: 'Cliente',
};

export function nombreDelRol(usuario: Pick<PerfilUsuario, 'clase' | 'rolAsignado'>): string {
  return usuario.rolAsignado?.nombre ?? ETIQUETAS_CLASE[usuario.clase];
}
