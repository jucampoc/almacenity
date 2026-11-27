import {
  calcularPermisosEfectivos,
  CATALOGO_PERMISOS,
  PERMISOS_POR_ROL,
  ROLES,
  type CatalogoPermisos,
  type EntradaHistorialPermisos,
  type PermisosUsuario,
} from '@almacenity/tipos';
import type { EntradaHistorialConUsuarios, UsuarioConAjustes } from './permisos.repository';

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

export function aPermisosUsuario(usuario: UsuarioConAjustes): PermisosUsuario {
  return {
    usuarioId: usuario.id,
    rol: usuario.rol,
    efectivos: calcularPermisosEfectivos(usuario.rol, usuario.permisos),
    porDefecto: [...PERMISOS_POR_ROL[usuario.rol]],
    ajustes: usuario.permisos.map(function (ajuste) {
      return {
        permiso: ajuste.permiso,
        tipo: ajuste.tipo,
        asignadoPor: { id: ajuste.asignadoPor.id, nombre: ajuste.asignadoPor.nombre },
        fecha: ajuste.actualizadoEn.toISOString(),
      };
    }),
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
