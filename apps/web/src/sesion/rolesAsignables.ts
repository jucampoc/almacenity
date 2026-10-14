import { ROLES, type Rol } from '@almacenity/tipos';

export function rolesAsignables(rolSesion: Rol | undefined, rolActual?: Rol): Rol[] {
  return ROLES.filter(function (rol) {
    return rol !== 'desarrollador' || rolSesion === 'desarrollador' || rolActual === rol;
  });
}
