import type { ClaseUsuario, PerfilUsuario } from '@almacenity/tipos';

export const ETIQUETAS_CLASE: Record<ClaseUsuario, string> = {
  desarrollador: 'Desarrollador',
  dueno: 'Administrador de la empresa',
  empleado: 'Empleado',
  cliente: 'Cliente',
};

const NOMBRE_GUARDADO_ROL_DUENO = 'Dueño';

interface RolConNombre {
  nombre: string;
  clase: ClaseUsuario;
}

export function nombreVisibleDelRol(rol: RolConNombre): string {
  return rol.clase === 'dueno' && rol.nombre === NOMBRE_GUARDADO_ROL_DUENO
    ? ETIQUETAS_CLASE.dueno
    : rol.nombre;
}

export function nombreDelRol(usuario: Pick<PerfilUsuario, 'clase' | 'rolAsignado'>): string {
  return usuario.rolAsignado
    ? nombreVisibleDelRol(usuario.rolAsignado)
    : ETIQUETAS_CLASE[usuario.clase];
}
