import { Body, Controller, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import type { CatalogoPermisos, PaginaHistorialPermisos, PermisosUsuario } from '@almacenity/tipos';
import { Permiso } from '../../comun/decoradores/permiso.decorator';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import { UsuarioActual } from '../../comun/decoradores/usuario-actual.decorator';
import { VALIDAR_ID } from '../../comun/validacion/validar-id';
import { CambiarPermisoDto } from './dto/cambiar-permiso.dto';
import { ListarHistorialPermisosDto } from './dto/listar-historial-permisos.dto';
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

  @Get('usuarios/:id/permisos/historial')
  listarHistorial(
    @Param('id', VALIDAR_ID) id: number,
    @Query() filtro: ListarHistorialPermisosDto,
  ): Promise<PaginaHistorialPermisos> {
    return this.servicio.listarHistorial(id, filtro);
  }

  @Put('usuarios/:id/permisos/:codigo')
  cambiarPermiso(
    @Param('id', VALIDAR_ID) id: number,
    @Param('codigo') codigo: string,
    @Body() solicitud: CambiarPermisoDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<PermisosUsuario> {
    return this.servicio.cambiarPermiso(id, codigo, solicitud, usuario);
  }

  @Post('usuarios/:id/permisos/restablecer')
  @HttpCode(200)
  restablecerPermisos(
    @Param('id', VALIDAR_ID) id: number,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<PermisosUsuario> {
    return this.servicio.restablecerPermisos(id, usuario);
  }
}
