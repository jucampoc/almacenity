import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import type { RolEmpresa } from '@almacenity/tipos';
import { Permiso } from '../../comun/decoradores/permiso.decorator';
import { UsuarioActual } from '../../comun/decoradores/usuario-actual.decorator';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import { VALIDAR_ID } from '../../comun/validacion/validar-id';
import { ActualizarRolDto } from './dto/actualizar-rol.dto';
import { CrearRolDto } from './dto/crear-rol.dto';
import { RolesService } from './roles.service';

@Permiso('roles.administrar')
@Controller('seguridad/roles')
export class RolesController {
  constructor(private readonly servicio: RolesService) {}

  @Get()
  listar(): Promise<RolEmpresa[]> {
    return this.servicio.listar();
  }

  @Get(':id')
  obtener(@Param('id', VALIDAR_ID) id: number): Promise<RolEmpresa> {
    return this.servicio.obtener(id);
  }

  @Post()
  crear(
    @Body() solicitud: CrearRolDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<RolEmpresa> {
    return this.servicio.crear(solicitud, usuario);
  }

  @Patch(':id')
  actualizar(
    @Param('id', VALIDAR_ID) id: number,
    @Body() solicitud: ActualizarRolDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<RolEmpresa> {
    return this.servicio.actualizar(id, solicitud, usuario);
  }

  @Delete(':id')
  @HttpCode(204)
  eliminar(
    @Param('id', VALIDAR_ID) id: number,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<void> {
    return this.servicio.eliminar(id, usuario);
  }
}
