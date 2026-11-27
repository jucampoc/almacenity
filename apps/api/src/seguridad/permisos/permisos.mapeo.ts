import {
  calcularPermisosDeRol,
  CATALOGO_PERMISOS,
  PERMISOS_POR_ROL,
  ROLES,
  type CatalogoPermisos,
  type EntradaHistorialPermisos,
  type PermisosUsuario,
} from '@almacenity/tipos';
import type { EntradaHistorialConUsuarios, UsuarioConRolYPermisos } from './permisos.repository';

export function construirCatalogoPermisos(): CatalogoPermisos {
  return CATALOGO_PERMISOS.map(function (definicion) {
    return {
      codigo: definicion.codigo,
      nombre: definicion.nombre,
      grupo: definicion.grupo,
      ambito: definicion.ambito,
      exclusivoDe: 'exclusivoDe' in definicion ? definicion.exclusivoDe : null,
      rolesPorDefecto: ROLES.filter(function (rol) {
        return PERMISOS_POR_ROL[rol].includes(definicion.codigo);
      }),
    };
  });
}

export function aPermisosUsuario(usuario: UsuarioConRolYPermisos): PermisosUsuario {
  const delRol = usuario.rolAsignado
    ? usuario.rolAsignado.permisos.map(function (fila) {
        return fila.permiso;
      })
    : [];
  const efectivos = calcularPermisosDeRol(usuario.clase, delRol);
  return {
    usuarioId: usuario.id,
    rol: usuario.rol,
    rolAsignado: usuario.rolAsignado
      ? {
          id: usuario.rolAsignado.id,
          nombre: usuario.rolAsignado.nombre,
          clase: usuario.rolAsignado.clase,
        }
      : null,
    efectivos,
    porDefecto: efectivos,
    ajustes: [],
  };
}

export function aEntradaHistorialPermisos(
  entrada: EntradaHistorialConUsuarios,
): EntradaHistorialPermisos {
  return {
    id: entrada.id,
    usuario: { id: entrada.usuario.id, nombre: entrada.usuario.nombre },
    permiso: entrada.permiso,
    accion: entrada.accion,
    fecha: entrada.fecha.toISOString(),
    realizadoPor: { id: entrada.realizadoPor.id, nombre: entrada.realizadoPor.nombre },
  };
}
