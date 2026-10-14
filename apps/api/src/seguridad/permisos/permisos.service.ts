import { Injectable, NotFoundException } from '@nestjs/common';
import type {
  CatalogoPermisos,
  FiltroHistorialPermisos,
  PaginaHistorialPermisos,
  PermisosUsuario,
} from '@almacenity/tipos';
import {
  aEntradaHistorialPermisos,
  aPermisosUsuario,
  construirCatalogoPermisos,
} from './permisos.mapeo';
import { PermisosRepository } from './permisos.repository';

export const MENSAJE_USUARIO_INEXISTENTE = 'El usuario no existe';
export const POR_PAGINA_HISTORIAL_PERMISOS = 20;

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
}
