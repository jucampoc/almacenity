import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type {
  DisponibilidadGoogle,
  EstadoVinculoGoogle,
  InicioGoogle,
  RespuestaVinculoGoogle,
  ResultadoEntradaCentral,
  SolicitudVinculoGoogle,
} from '@almacenity/tipos';
import {
  IdentificadorLimite,
  LimiteOperacion,
} from '../../comun/decoradores/limite-operacion.decorator';
import { Publico } from '../../comun/decoradores/publico.decorator';
import { SoloSesion } from '../../comun/decoradores/solo-sesion.decorator';
import { MENSAJE_SESION_INVALIDA } from '../../comun/mensajes';
import type { SolicitudAutenticada } from '../../comun/tipos/solicitud-autenticada';
import { contextoCentralDe } from '../cuentas/central-cuentas.service';
import { peticionMfaDe } from '../mfa/contexto-mfa.service';
import { reautenticacionDe } from '../mfa/dto/mfa.dto';
import type { SesionMfaActual } from '../mfa/gestion-mfa.service';
import {
  CompletarEntradaGoogleDto,
  CompletarVinculoGoogleDto,
  EntradaGoogleDto,
  VinculoGoogleDto,
} from './dto/google.dto';
import { GoogleService, type InicioRealizado } from './google.service';
import {
  MENSAJE_DESVINCULO_GOOGLE_COMPLETO,
  MENSAJE_VINCULO_GOOGLE_COMPLETO,
} from './reglas-google';

function actualDe(peticion: SolicitudAutenticada): SesionMfaActual {
  if (!peticion.usuario) {
    throw new UnauthorizedException(MENSAJE_SESION_INVALIDA);
  }
  return {
    usuario: peticion.usuario,
    sesionCuenta: peticion.sesionCuenta,
    peticion: peticionMfaDe(peticion),
  };
}

function credencialesDe({ contrasena, reautenticacion }: VinculoGoogleDto): SolicitudVinculoGoogle {
  return {
    contrasena,
    reautenticacion: reautenticacion ? reautenticacionDe(reautenticacion) : undefined,
  };
}

function responderInicio(respuesta: Response, inicio: InicioRealizado): InicioGoogle {
  respuesta.setHeader('Cache-Control', 'no-store');
  respuesta.setHeader('Set-Cookie', inicio.cookie);
  return inicio.respuesta;
}

@Controller('seguridad/google')
export class GoogleController {
  constructor(private readonly servicio: GoogleService) {}

  @Publico()
  @Get('disponibilidad')
  disponibilidad(@Req() peticion: Request): DisponibilidadGoogle {
    return this.servicio.disponibilidad(peticion.hostname);
  }

  @Publico()
  @LimiteOperacion('inicio_sesion')
  @Post('entrada')
  @HttpCode(200)
  async iniciarEntrada(
    @Body() solicitud: EntradaGoogleDto,
    @Req() peticion: Request,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<InicioGoogle> {
    return responderInicio(
      respuesta,
      await this.servicio.iniciarEntrada(solicitud, contextoCentralDe(peticion)),
    );
  }

  @Publico()
  @LimiteOperacion('inicio_sesion')
  @Post('registro')
  @HttpCode(200)
  async iniciarRegistro(
    @Req() peticion: Request,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<InicioGoogle> {
    return responderInicio(
      respuesta,
      await this.servicio.iniciarRegistro(contextoCentralDe(peticion)),
    );
  }

  @Publico()
  @LimiteOperacion('inicio_sesion')
  @Get('retorno')
  async retorno(@Req() peticion: Request, @Res() respuesta: Response): Promise<void> {
    const inicio = peticion.originalUrl.indexOf('?');
    const retorno = await this.servicio.recibir({
      hostname: peticion.hostname,
      consulta: inicio < 0 ? '' : peticion.originalUrl.slice(inicio + 1),
      cookies: peticion.headers.cookie,
    });
    respuesta.setHeader('Cache-Control', 'no-store');
    if (retorno.cookie) {
      respuesta.setHeader('Set-Cookie', retorno.cookie);
    }
    respuesta.redirect(303, retorno.destino);
  }

  @Publico()
  @LimiteOperacion('inicio_sesion')
  @Post('entrada/completar')
  @HttpCode(200)
  async completarEntrada(
    @Body() solicitud: CompletarEntradaGoogleDto,
    @Req() peticion: Request,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<ResultadoEntradaCentral> {
    const realizada = await this.servicio.completarEntrada(solicitud, contextoCentralDe(peticion));
    respuesta.setHeader('Cache-Control', 'no-store');
    respuesta.setHeader('Set-Cookie', realizada.cookies);
    return realizada.respuesta;
  }

  @SoloSesion()
  @Get()
  estado(
    @Req() peticion: SolicitudAutenticada,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<EstadoVinculoGoogle> {
    respuesta.setHeader('Cache-Control', 'no-store');
    return this.servicio.estado(actualDe(peticion));
  }

  @SoloSesion()
  @LimiteOperacion('credenciales_propias')
  @IdentificadorLimite('cuenta')
  @Post('vinculo')
  @HttpCode(200)
  async iniciarVinculo(
    @Body() solicitud: VinculoGoogleDto,
    @Req() peticion: SolicitudAutenticada,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<InicioGoogle> {
    const inicio = await this.servicio.iniciarVinculo(
      actualDe(peticion),
      credencialesDe(solicitud),
    );
    return responderInicio(respuesta, inicio);
  }

  @SoloSesion()
  @LimiteOperacion('credenciales_propias')
  @IdentificadorLimite('cuenta')
  @Post('vinculo/completar')
  @HttpCode(200)
  async completarVinculo(
    @Body() { intento }: CompletarVinculoGoogleDto,
    @Req() peticion: SolicitudAutenticada,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<RespuestaVinculoGoogle> {
    const cookies = await this.servicio.completarVinculo(actualDe(peticion), intento);
    respuesta.setHeader('Cache-Control', 'no-store');
    respuesta.setHeader('Set-Cookie', cookies);
    return { mensaje: MENSAJE_VINCULO_GOOGLE_COMPLETO };
  }

  @SoloSesion()
  @LimiteOperacion('credenciales_propias')
  @IdentificadorLimite('cuenta')
  @Post('desvinculo')
  @HttpCode(200)
  async desvincular(
    @Body() solicitud: VinculoGoogleDto,
    @Req() peticion: SolicitudAutenticada,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<RespuestaVinculoGoogle> {
    const cookie = await this.servicio.desvincular(actualDe(peticion), credencialesDe(solicitud));
    respuesta.setHeader('Cache-Control', 'no-store');
    respuesta.setHeader('Set-Cookie', cookie);
    return { mensaje: MENSAJE_DESVINCULO_GOOGLE_COMPLETO };
  }
}
