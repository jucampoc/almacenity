import { LimitarFallosPlataforma } from '../limites/limitar-fallos-plataforma';
import { Body, Controller, HttpCode, Post, Req, Res } from '@nestjs/common';
import type {
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/server';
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
import { RespuestaWebauthnDto } from './dto/respuesta-webauthn.dto';
import type { SesionRotada } from './mfa-plataforma.service';
import { PasskeysPlataformaService } from './passkeys-plataforma.service';
import {
  IdentificadorLimite,
  LimiteOperacion,
} from '../../comun/decoradores/limite-operacion.decorator';

export interface RespuestaRegistroPasskey {
  mfaCompletado: true;
  codigosRecuperacion: string[] | null;
}

function sesionDe(solicitud: SolicitudPlataforma): SesionPlataformaActual {
  return solicitud.sesionPlataforma as SesionPlataformaActual;
}

@ControladorPlataforma()
@LimiteOperacion('sesion_operador')
@IdentificadorLimite('operador')
@Controller('plataforma/mfa/passkeys')
export class PasskeysPlataformaController {
  constructor(
    private readonly passkeys: PasskeysPlataformaService,
    private readonly origenes: OrigenPlataformaService,
  ) {}

  private fijarSesion(respuesta: Response, sesion: SesionRotada): void {
    respuesta.setHeader(
      'Set-Cookie',
      cookieDeSesion(this.origenes.exigir(), sesion.identificador, sesion.venceEn),
    );
  }

  @AntesDeMfa()
  @Post('opciones-registro')
  @HttpCode(200)
  opcionesRegistro(
    @Req() solicitud: SolicitudPlataforma,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<PublicKeyCredentialCreationOptionsJSON> {
    respuesta.setHeader('Cache-Control', 'no-store');
    return this.passkeys.opcionesRegistro(sesionDe(solicitud));
  }

  @AntesDeMfa()
  @Post('registro')
  @HttpCode(200)
  async registrar(
    @Body() cuerpo: RespuestaWebauthnDto,
    @Req() solicitud: SolicitudPlataforma,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<RespuestaRegistroPasskey> {
    const registro = await this.passkeys.registrar(sesionDe(solicitud), cuerpo.respuesta);
    if (registro.sesionNueva) {
      this.fijarSesion(respuesta, registro.sesionNueva);
    }
    respuesta.setHeader('Cache-Control', 'no-store');
    return { mfaCompletado: true, codigosRecuperacion: registro.codigosRecuperacion };
  }

  @AntesDeMfa()
  @Post('opciones-verificacion')
  @HttpCode(200)
  opcionesVerificacion(
    @Req() solicitud: SolicitudPlataforma,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<PublicKeyCredentialRequestOptionsJSON> {
    respuesta.setHeader('Cache-Control', 'no-store');
    return this.passkeys.opcionesVerificacion(sesionDe(solicitud));
  }

  @AntesDeMfa()
  @LimitarFallosPlataforma('operador')
  @Post('verificacion')
  @HttpCode(200)
  async verificar(
    @Body() cuerpo: RespuestaWebauthnDto,
    @Req() solicitud: SolicitudPlataforma,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<{ mfaCompletado: true }> {
    this.fijarSesion(
      respuesta,
      await this.passkeys.verificar(sesionDe(solicitud), cuerpo.respuesta),
    );
    return { mfaCompletado: true };
  }

  @CuentaPropiaPlataforma()
  @Post('opciones-reautenticacion')
  @HttpCode(200)
  opcionesReautenticacion(
    @Req() solicitud: SolicitudPlataforma,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<PublicKeyCredentialRequestOptionsJSON> {
    respuesta.setHeader('Cache-Control', 'no-store');
    return this.passkeys.opcionesReautenticacion(sesionDe(solicitud));
  }

  @CuentaPropiaPlataforma()
  @LimitarFallosPlataforma('operador')
  @Post('reautenticacion')
  @HttpCode(204)
  async reautenticar(
    @Body() cuerpo: RespuestaWebauthnDto,
    @Req() solicitud: SolicitudPlataforma,
  ): Promise<void> {
    await this.passkeys.reautenticar(sesionDe(solicitud), cuerpo.respuesta);
  }
}
