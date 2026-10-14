import type { PerfilUsuario, Permiso, Rol } from '@almacenity/tipos';

export interface RequisitoAcceso {
  permisos?: readonly Permiso[];
  soloRol?: Rol;
}

export function cumpleRequisito(usuario: PerfilUsuario, requisito: RequisitoAcceso): boolean {
  if (requisito.soloRol && usuario.rol !== requisito.soloRol) {
    return false;
  }
  if (!requisito.permisos || requisito.permisos.length === 0) {
    return true;
  }
  return requisito.permisos.some(function (permiso) {
    return usuario.permisos.includes(permiso);
  });
}
