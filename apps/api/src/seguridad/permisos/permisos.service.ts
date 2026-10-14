import { Injectable, NotFoundException } from '@nestjs/common';
import type { CatalogoPermisos, PermisosUsuario } from '@almacenity/tipos';
import { aPermisosUsuario, construirCatalogoPermisos } from './permisos.mapeo';
import { PermisosRepository } from './permisos.repository';

export const MENSAJE_USUARIO_INEXISTENTE = 'El usuario no existe';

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
}
