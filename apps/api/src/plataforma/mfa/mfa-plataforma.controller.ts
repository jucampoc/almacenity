import { LimitarFallosPlataforma } from '../limites/limitar-fallos-plataforma';
import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import type { Response } from 'express';
import {
  AntesDeMfa,
  ControladorPlataforma,
  CuentaPropiaPlataforma,
} from '../../comun/decoradores/plataforma.decorator';
import { cookieDeSesion } from '../autenticacion/cookie-sesion';
import { OrigenPlataformaService } from '../autenticacion/origen-plataforma.service';
import type {
  SesionPlataformaActual,
  SolicitudPlataforma,
} from '../autenticacion/solicitud-plataforma';
import { CodigoMfaDto } from './dto/codigo-mfa.dto';
import {
  MfaPlataformaService,
  type EstadoMfaPlataforma,
  type RegistroTotp,
  type SesionRotada,
} from './mfa-plataforma.service';
import {
  IdentificadorLimite,
  LimiteOperacion,
} from '../../comun/decoradores/limite-operacion.decorator';

export interface RespuestaMfaCompletado {
  mfaCompletado: true;
}

export interface RespuestaCodigosRecuperacion {
  codigosRecuperacion: string[];
}

function sesionDe(solicitud: SolicitudPlataforma): SesionPlataformaActual {
  return solicitud.sesionPlataforma as SesionPlataformaActual;
}

@ControladorPlataforma()
@LimiteOperacion('sesion_operador')
@IdentificadorLimite('operador')
@Controller('plataforma/mfa')
export class MfaPlataformaController {
  constructor(
    private readonly mfa: MfaPlataformaService,
    private readonly origenes: OrigenPlataformaService,
  ) {}

  private fijarSesion(respuesta: Response, sesion: SesionRotada): void {
    respuesta.setHeader(
      'Set-Cookie',
      cookieDeSesion(this.origenes.exigir(), sesion.identificador, sesion.venceEn),
    );
  }

  @AntesDeMfa()
  @Get()
  estado(@Req() solicitud: SolicitudPlataforma): Promise<EstadoMfaPlataforma> {
    return this.mfa.estado(sesionDe(solicitud));
  }

  @AntesDeMfa()
  @Post('totp')
  @HttpCode(200)
  registrarTotp(
    @Req() solicitud: SolicitudPlataforma,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<RegistroTotp> {
    respuesta.setHeader('Cache-Control', 'no-store');
    return this.mfa.registrarTotp(sesionDe(solicitud));
  }

  @AntesDeMfa()
  @Post('totp/confirmar')
  @HttpCode(200)
  async confirmarTotp(
    @Body() cuerpo: CodigoMfaDto,
    @Req() solicitud: SolicitudPlataforma,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<RespuestaCodigosRecuperacion & RespuestaMfaCompletado> {
    const confirmacion = await this.mfa.confirmarTotp(sesionDe(solicitud), cuerpo.codigo);
    if (confirmacion.sesionNueva) {
      this.fijarSesion(respuesta, confirmacion.sesionNueva);
    }
    respuesta.setHeader('Cache-Control', 'no-store');
    return { mfaCompletado: true, codigosRecuperacion: confirmacion.codigosRecuperacion };
  }

  @AntesDeMfa()
  @LimitarFallosPlataforma('operador')
  @Post('totp/verificar')
  @HttpCode(200)
  async verificarTotp(
    @Body() cuerpo: CodigoMfaDto,
    @Req() solicitud: SolicitudPlataforma,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<RespuestaMfaCompletado> {
    this.fijarSesion(respuesta, await this.mfa.verificarTotp(sesionDe(solicitud), cuerpo.codigo));
    return { mfaCompletado: true };
  }

  @AntesDeMfa()
  @LimitarFallosPlataforma('operador')
  @Post('recuperacion')
  @HttpCode(200)
  async usarCodigoRecuperacion(
    @Body() cuerpo: CodigoMfaDto,
    @Req() solicitud: SolicitudPlataforma,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<RespuestaMfaCompletado> {
    this.fijarSesion(
      respuesta,
      await this.mfa.usarCodigoRecuperacion(sesionDe(solicitud), cuerpo.codigo),
    );
    return { mfaCompletado: true };
  }

  @CuentaPropiaPlataforma()
  @LimitarFallosPlataforma('operador')
  @Post('reautenticacion/totp')
  @HttpCode(204)
  async reautenticar(
    @Body() cuerpo: CodigoMfaDto,
    @Req() solicitud: SolicitudPlataforma,
  ): Promise<void> {
    await this.mfa.reautenticarTotp(sesionDe(solicitud), cuerpo.codigo);
  }

  @CuentaPropiaPlataforma()
  @Post('codigos-recuperacion')
  @HttpCode(200)
  async regenerarCodigos(
    @Req() solicitud: SolicitudPlataforma,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<RespuestaCodigosRecuperacion> {
    respuesta.setHeader('Cache-Control', 'no-store');
    return { codigosRecuperacion: await this.mfa.regenerarCodigos(sesionDe(solicitud)) };
  }
}
