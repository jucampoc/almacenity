import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import type { RespuestaInicioSesion, SolicitudInicioSesion } from '@almacenity/tipos';
import { SeguridadService } from './seguridad.service';

@Controller('seguridad')
export class SeguridadController {
  constructor(private readonly servicio: SeguridadService) {}

  @Post('iniciar-sesion')
  @HttpCode(200)
  iniciarSesion(@Body() solicitud: SolicitudInicioSesion): Promise<RespuestaInicioSesion> {
    return this.servicio.iniciarSesion(solicitud);
  }
}
