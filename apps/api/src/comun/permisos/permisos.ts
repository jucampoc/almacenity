import { calcularPermisosDeRol, type ClaseUsuario, type Permiso } from '@almacenity/tipos';

export const SELECCION_PERMISOS_DEL_ROL = {
  clase: true,
  rolAsignado: { select: { permisos: { select: { permiso: true } } } },
} as const;

export interface UsuarioConPermisosDelRol {
  clase: ClaseUsuario;
  rolAsignado: { permisos: { permiso: string }[] } | null;
}

export function permisosDelUsuario(usuario: UsuarioConPermisosDelRol): Permiso[] {
  return calcularPermisosDeRol(
    usuario.clase,
    usuario.rolAsignado
      ? usuario.rolAsignado.permisos.map(function (fila) {
          return fila.permiso;
        })
      : [],
  );
}

export function tienePermiso(permisos: readonly string[], permiso: Permiso): boolean {
  return permisos.includes(permiso);
}

export function puedeVerCostos(permisos: readonly string[]): boolean {
  return tienePermiso(permisos, 'costos.ver');
}
