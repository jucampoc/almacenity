import { Controller, Get, Param } from '@nestjs/common';
import type { CatalogoPermisos, PermisosUsuario } from '@almacenity/tipos';
import { Permiso } from '../../comun/decoradores/permiso.decorator';
import { VALIDAR_ID } from '../../comun/validacion/validar-id';
import { PermisosService } from './permisos.service';

@Permiso('permisos.administrar')
@Controller('seguridad')
export class PermisosController {
  constructor(private readonly servicio: PermisosService) {}

  @Get('permisos/catalogo')
  obtenerCatalogo(): CatalogoPermisos {
    return this.servicio.obtenerCatalogo();
  }

  @Get('usuarios/:id/permisos')
  obtenerPermisosUsuario(@Param('id', VALIDAR_ID) id: number): Promise<PermisosUsuario> {
    return this.servicio.obtenerPermisosUsuario(id);
  }
}
