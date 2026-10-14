import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  CATALOGO_PERMISOS,
  esPermiso,
  PERMISOS_POR_ROL,
  permisoConcedibleA,
  type CatalogoPermisos,
  type FiltroHistorialPermisos,
  type PaginaHistorialPermisos,
  type PermisosUsuario,
  type Rol,
  type SolicitudCambiarPermiso,
} from '@almacenity/tipos';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import {
  aEntradaHistorialPermisos,
  aPermisosUsuario,
  construirCatalogoPermisos,
} from './permisos.mapeo';
import type { Transaccion } from '../../inventario/movimientos/movimientos.repository';
import {
  ACCION_POR_ESTADO,
  ajusteSigueVigente,
  calcularAjusteNormalizado,
} from './permisos.normalizacion';
import {
  PermisosRepository,
  type DatosEntradaHistorial,
  type UsuarioBloqueado,
  type UsuarioConAjustes,
} from './permisos.repository';

export const MENSAJE_USUARIO_INEXISTENTE = 'El usuario no existe';
export const POR_PAGINA_HISTORIAL_PERMISOS = 20;
export const MENSAJE_PERMISO_DESCONOCIDO = 'El permiso no existe';
export const MENSAJE_PERMISOS_PROPIOS = 'No puedes cambiar tus propios permisos';
export const MENSAJE_RESTABLECER_PROPIOS = 'No puedes restablecer tus propios permisos';
export const MENSAJE_PERMISOS_DESARROLLADOR =
  'Los permisos de un desarrollador no se pueden cambiar: siempre tiene todos';

export function mensajePermisoExclusivo(codigo: string, rol: string): string {
  const definicion = CATALOGO_PERMISOS.find(function (permiso) {
    return permiso.codigo === codigo;
  });
  const exclusivoDe = definicion && 'exclusivoDe' in definicion ? definicion.exclusivoDe : '';
  return `El permiso ${codigo} es exclusivo del rol ${exclusivoDe} y no se puede cambiar a un usuario con rol ${rol}`;
}

function entradasRestablecer(
  usuarioId: number,
  codigos: string[],
  autorId: number,
): DatosEntradaHistorial[] {
  return codigos.map(function (codigo) {
    return { usuarioId, permiso: codigo, accion: 'restablecer', realizadoPorId: autorId };
  });
}

@Injectable()
export class PermisosService {
  constructor(private readonly repositorio: PermisosRepository) {}

  obtenerCatalogo(): CatalogoPermisos {
    return construirCatalogoPermisos();
  }

  async obtenerPermisosUsuario(id: number): Promise<PermisosUsuario> {
    const usuario = await this.repositorio.buscarUsuarioConAjustes(id);
    if (!usuario) {
      throw new NotFoundException(MENSAJE_USUARIO_INEXISTENTE);
    }
    return aPermisosUsuario(usuario);
  }

  async listarHistorial(
    usuarioId: number,
    filtro: FiltroHistorialPermisos,
  ): Promise<PaginaHistorialPermisos> {
    if (!(await this.repositorio.existeUsuario(usuarioId))) {
      throw new NotFoundException(MENSAJE_USUARIO_INEXISTENTE);
    }
    const pagina = filtro.pagina ?? 1;
    const porPagina = filtro.porPagina ?? POR_PAGINA_HISTORIAL_PERMISOS;
    const [entradas, total] = await this.repositorio.listarHistorial({
      usuarioId,
      saltar: (pagina - 1) * porPagina,
      tomar: porPagina,
    });
    return {
      entradas: entradas.map(aEntradaHistorialPermisos),
      total,
      pagina,
      porPagina,
      totalPaginas: Math.ceil(total / porPagina),
    };
  }

  async cambiarPermiso(
    usuarioId: number,
    codigo: string,
    solicitud: SolicitudCambiarPermiso,
    actor: UsuarioAutenticado,
  ): Promise<PermisosUsuario> {
    if (usuarioId === actor.sub) {
      throw new BadRequestException(MENSAJE_PERMISOS_PROPIOS);
    }
    if (!esPermiso(codigo)) {
      throw new BadRequestException(MENSAJE_PERMISO_DESCONOCIDO);
    }
    const repositorio = this.repositorio;
    const actualizado = await repositorio.enTransaccion(async function (tx) {
      const usuario = await repositorio.bloquearUsuario(tx, usuarioId);
      if (!usuario) {
        throw new NotFoundException(MENSAJE_USUARIO_INEXISTENTE);
      }
      if (usuario.rol === 'desarrollador') {
        throw new BadRequestException(MENSAJE_PERMISOS_DESARROLLADOR);
      }
      if (!permisoConcedibleA(codigo, usuario.rol)) {
        throw new BadRequestException(mensajePermisoExclusivo(codigo, usuario.rol));
      }
      const deseado = calcularAjusteNormalizado(
        solicitud.estado,
        PERMISOS_POR_ROL[usuario.rol].includes(codigo),
      );
      const actual = await repositorio.buscarTipoAjuste(tx, usuarioId, codigo);
      if (actual !== deseado) {
        if (deseado === null) {
          await repositorio.eliminarAjuste(tx, usuarioId, codigo);
        } else {
          await repositorio.guardarAjuste(tx, {
            usuarioId,
            permiso: codigo,
            tipo: deseado,
            asignadoPorId: actor.sub,
          });
        }
        await repositorio.registrarHistorial(tx, {
          usuarioId,
          permiso: codigo,
          accion: ACCION_POR_ESTADO[solicitud.estado],
          realizadoPorId: actor.sub,
        });
      }
      return (await repositorio.buscarUsuarioConAjustes(usuarioId, tx)) as UsuarioConAjustes;
    });
    return aPermisosUsuario(actualizado);
  }

  async restablecerPermisos(
    usuarioId: number,
    actor: UsuarioAutenticado,
  ): Promise<PermisosUsuario> {
    if (usuarioId === actor.sub) {
      throw new BadRequestException(MENSAJE_RESTABLECER_PROPIOS);
    }
    const repositorio = this.repositorio;
    const actualizado = await repositorio.enTransaccion(async function (tx) {
      const usuario = await repositorio.bloquearUsuario(tx, usuarioId);
      if (!usuario) {
        throw new NotFoundException(MENSAJE_USUARIO_INEXISTENTE);
      }
      if (usuario.rol === 'desarrollador') {
        throw new BadRequestException(MENSAJE_PERMISOS_DESARROLLADOR);
      }
      const codigos = await repositorio.listarCodigosAjustes(tx, usuarioId);
      if (codigos.length > 0) {
        await repositorio.eliminarAjustes(tx, usuarioId);
        await repositorio.registrarHistorialVarios(
          tx,
          entradasRestablecer(usuarioId, codigos, actor.sub),
        );
      }
      return (await repositorio.buscarUsuarioConAjustes(usuarioId, tx)) as UsuarioConAjustes;
    });
    return aPermisosUsuario(actualizado);
  }

  bloquearUsuario(tx: Transaccion, usuarioId: number): Promise<UsuarioBloqueado | null> {
    return this.repositorio.bloquearUsuario(tx, usuarioId);
  }

  async limpiarAjustesPorCambioDeRol(
    tx: Transaccion,
    usuarioId: number,
    rolNuevo: Rol,
    autorId: number,
  ): Promise<string[]> {
    const ajustes = await this.repositorio.listarAjustes(tx, usuarioId);
    const obsoletos = ajustes
      .filter(function (ajuste) {
        return !ajusteSigueVigente(ajuste, rolNuevo);
      })
      .map(function (ajuste) {
        return ajuste.permiso;
      });
    if (obsoletos.length === 0) {
      return [];
    }
    await this.repositorio.eliminarAjustesDe(tx, usuarioId, obsoletos);
    await this.repositorio.registrarHistorialVarios(
      tx,
      entradasRestablecer(usuarioId, obsoletos, autorId),
    );
    return obsoletos;
  }
}
