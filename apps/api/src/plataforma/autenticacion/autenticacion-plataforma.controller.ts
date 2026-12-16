import { LimitarFallosPlataforma } from '../limites/limitar-fallos-plataforma';
import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import type { Response } from 'express';
import {
  AntesDeMfa,
  ControladorPlataforma,
  SinSesionPlataforma,
} from '../../comun/decoradores/plataforma.decorator';
import {
  AutenticacionPlataformaService,
  type EstadoSesionPlataforma,
} from './autenticacion-plataforma.service';
import { cookieDeCierre, cookieDeSesion, leerCookie, nombreCookieSesion } from './cookie-sesion';
import { IniciarSesionPlataformaDto } from './dto/iniciar-sesion-plataforma.dto';
import { OrigenPlataformaService } from './origen-plataforma.service';
import type { SesionPlataformaActual, SolicitudPlataforma } from './solicitud-plataforma';
import {
  IdentificadorLimite,
  LimiteOperacion,
} from '../../comun/decoradores/limite-operacion.decorator';

export interface RespuestaInicioSesionPlataforma {
  mfaCompletado: boolean;
  venceEn: string;
}

@ControladorPlataforma()
@Controller('plataforma/sesion')
export class AutenticacionPlataformaController {
  constructor(
    private readonly autenticacion: AutenticacionPlataformaService,
    private readonly origenes: OrigenPlataformaService,
  ) {}

  @SinSesionPlataforma()
  @LimitarFallosPlataforma('correo')
  @LimiteOperacion('sesion_operador')
  @IdentificadorLimite('correo_operador')
  @Post('iniciar')
  @HttpCode(200)
  async iniciar(
    @Body() cuerpo: IniciarSesionPlataformaDto,
    @Req() solicitud: SolicitudPlataforma,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<RespuestaInicioSesionPlataforma> {
    const origen = this.origenes.exigir();
    const anterior = leerCookie(solicitud.headers.cookie, nombreCookieSesion(origen));
    const sesion = await this.autenticacion.iniciarSesion(
      cuerpo.correo,
      cuerpo.contrasena,
      anterior,
    );
    respuesta.setHeader('Set-Cookie', cookieDeSesion(origen, sesion.identificador, sesion.venceEn));
    respuesta.setHeader('Cache-Control', 'no-store');
    return { mfaCompletado: false, venceEn: sesion.venceEn.toISOString() };
  }

  @AntesDeMfa()
  @Get()
  estado(@Req() solicitud: SolicitudPlataforma): Promise<EstadoSesionPlataforma> {
    return this.autenticacion.estado(solicitud.sesionPlataforma as SesionPlataformaActual);
  }

  @AntesDeMfa()
  @Post('cerrar')
  @HttpCode(204)
  async cerrar(
    @Req() solicitud: SolicitudPlataforma,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<void> {
    await this.autenticacion.cerrarSesion(solicitud.sesionPlataforma as SesionPlataformaActual);
    respuesta.setHeader('Set-Cookie', cookieDeCierre(this.origenes.exigir()));
  }
}
