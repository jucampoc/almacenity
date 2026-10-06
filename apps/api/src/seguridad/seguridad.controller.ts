import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { Publico } from '../comun/decoradores/publico.decorator';
import type { RespuestaInicioSesion, SolicitudInicioSesion } from '@almacenity/tipos';
import { SeguridadService } from './seguridad.service';

@Controller('seguridad')
export class SeguridadController {
  constructor(private readonly servicio: SeguridadService) {}

  @Publico()
  @Post('iniciar-sesion')
  @HttpCode(200)
  iniciarSesion(@Body() solicitud: SolicitudInicioSesion): Promise<RespuestaInicioSesion> {
    return this.servicio.iniciarSesion(solicitud);
  }
}
