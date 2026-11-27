import type { ClaseUsuario, PerfilUsuario, Permiso } from '@almacenity/tipos';

export interface RequisitoAcceso {
  permisos?: readonly Permiso[];
  soloClase?: ClaseUsuario;
}

export function esDueno(usuario: PerfilUsuario | null | undefined): boolean {
  return usuario?.clase === 'dueno';
}

export function cumpleRequisito(usuario: PerfilUsuario, requisito: RequisitoAcceso): boolean {
  if (requisito.soloClase && usuario.clase !== requisito.soloClase) {
    return false;
  }
  if (!requisito.permisos || requisito.permisos.length === 0) {
    return true;
  }
  return requisito.permisos.some(function (permiso) {
    return usuario.permisos.includes(permiso);
  });
}
