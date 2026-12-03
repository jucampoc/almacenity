import { Body, Controller, Get, Param, Patch, Query } from '@nestjs/common';
import type { UsuarioResumen } from '@almacenity/tipos';
import { Permiso } from '../../comun/decoradores/permiso.decorator';
import { UsuarioActual } from '../../comun/decoradores/usuario-actual.decorator';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import { VALIDAR_ID } from '../../comun/validacion/validar-id';
import { ActualizarEmpleadoDto } from './dto/actualizar-empleado.dto';
import { ListarEmpleadosDto } from './dto/listar-empleados.dto';
import { EmpleadosService } from './empleados.service';

@Permiso('empleados.gestionar')
@Controller('seguridad/empleados')
export class EmpleadosController {
  constructor(private readonly servicio: EmpleadosService) {}

  @Get()
  listar(
    @Query() filtro: ListarEmpleadosDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<UsuarioResumen[]> {
    return this.servicio.listar(filtro, usuario);
  }

  @Get(':id')
  obtener(
    @Param('id', VALIDAR_ID) id: number,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<UsuarioResumen> {
    return this.servicio.obtener(id, usuario);
  }

  @Patch(':id')
  actualizar(
    @Param('id', VALIDAR_ID) id: number,
    @Body() solicitud: ActualizarEmpleadoDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<UsuarioResumen> {
    return this.servicio.actualizar(id, solicitud, usuario);
  }
}
