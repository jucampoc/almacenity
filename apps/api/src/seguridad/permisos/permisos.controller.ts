import { Controller, Get, Param, Query } from '@nestjs/common';
import type { CatalogoPermisos, PaginaHistorialPermisos, PermisosUsuario } from '@almacenity/tipos';
import { Permiso } from '../../comun/decoradores/permiso.decorator';
import { VALIDAR_ID } from '../../comun/validacion/validar-id';
import { ListarHistorialPermisosDto } from './dto/listar-historial-permisos.dto';
import { PermisosService } from './permisos.service';

@Permiso('permisos.administrar', 'roles.administrar')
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

  @Get('usuarios/:id/permisos/historial')
  listarHistorial(
    @Param('id', VALIDAR_ID) id: number,
    @Query() filtro: ListarHistorialPermisosDto,
  ): Promise<PaginaHistorialPermisos> {
    return this.servicio.listarHistorial(id, filtro);
  }
}
