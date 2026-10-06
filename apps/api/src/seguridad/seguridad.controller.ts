import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { Publico } from '../comun/decoradores/publico.decorator';
import type { CargaToken, RespuestaInicioSesion, UsuarioSesion } from '@almacenity/tipos';
import { UsuarioActual } from '../comun/decoradores/usuario-actual.decorator';
import { IniciarSesionDto } from './dto/iniciar-sesion.dto';
import { SeguridadService } from './seguridad.service';

@Controller('seguridad')
export class SeguridadController {
  constructor(private readonly servicio: SeguridadService) {}

  @Publico()
  @Post('iniciar-sesion')
  @HttpCode(200)
  iniciarSesion(@Body() solicitud: IniciarSesionDto): Promise<RespuestaInicioSesion> {
    return this.servicio.iniciarSesion(solicitud);
  }

  @Get('perfil')
  obtenerPerfil(@UsuarioActual() usuario: CargaToken): Promise<UsuarioSesion> {
    return this.servicio.obtenerPerfil(usuario.sub);
  }
}
