import { Body, Controller, Delete, Get, HttpCode, Put } from '@nestjs/common';
import { PERMISO_AVISOS_PEDIDOS, type ConfiguracionPush } from '@almacenity/tipos';
import { Permiso } from '../decoradores/permiso.decorator';
import { UsuarioActual } from '../decoradores/usuario-actual.decorator';
import type { UsuarioAutenticado } from '../tipos/solicitud-autenticada';
import {
  EliminarSuscripcionPushDto,
  GuardarSuscripcionPushDto,
} from './dto/guardar-suscripcion-push.dto';
import { PushService } from './push.service';

@Controller('push')
export class PushController {
  constructor(private readonly servicio: PushService) {}

  @Permiso(PERMISO_AVISOS_PEDIDOS)
  @Get('configuracion')
  obtenerConfiguracion(): ConfiguracionPush {
    return this.servicio.obtenerConfiguracion();
  }

  @Permiso(PERMISO_AVISOS_PEDIDOS)
  @Put('suscripcion')
  @HttpCode(204)
  guardarSuscripcion(
    @Body() solicitud: GuardarSuscripcionPushDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<void> {
    return this.servicio.guardarSuscripcion(usuario.sub, solicitud);
  }

  @Delete('suscripcion')
  @HttpCode(204)
  eliminarSuscripcion(
    @Body() solicitud: EliminarSuscripcionPushDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<void> {
    return this.servicio.eliminarSuscripcion(usuario.sub, solicitud.endpoint);
  }
}
