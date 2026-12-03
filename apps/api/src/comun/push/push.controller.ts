import { Body, Controller, Delete, Get, HttpCode, Put } from '@nestjs/common';
import type { ConfiguracionPush } from '@almacenity/tipos';
import { SoloSesion } from '../decoradores/solo-sesion.decorator';
import { UsuarioActual } from '../decoradores/usuario-actual.decorator';
import type { UsuarioAutenticado } from '../tipos/solicitud-autenticada';
import {
  EliminarSuscripcionPushDto,
  GuardarSuscripcionPushDto,
} from './dto/guardar-suscripcion-push.dto';
import { PushService } from './push.service';

@SoloSesion()
@Controller('push')
export class PushController {
  constructor(private readonly servicio: PushService) {}

  @Get('configuracion')
  obtenerConfiguracion(): ConfiguracionPush {
    return this.servicio.obtenerConfiguracion();
  }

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
