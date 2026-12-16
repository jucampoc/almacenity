import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import type { EstadoIngresoMfa, RegistroTotpCuenta, RespuestaAccesoMfa } from '@almacenity/tipos';
import { Publico } from '../../comun/decoradores/publico.decorator';
import { peticionMfaDe } from './contexto-mfa.service';
import { CodigoMfaDto, RespuestaPasskeyDto } from './dto/mfa.dto';
import { IngresosMfaService, type AccesoMfaRealizado } from './ingresos-mfa.service';
import { LimiteOperacion } from '../../comun/decoradores/limite-operacion.decorator';

export function responderAcceso(
  respuesta: Response,
  realizado: AccesoMfaRealizado,
): RespuestaAccesoMfa {
  respuesta.setHeader('Cache-Control', 'no-store');
  if (realizado.cookie) {
    respuesta.setHeader('Set-Cookie', realizado.cookie);
  }
  return realizado.respuesta;
}

@Publico()
@LimiteOperacion('mfa')
@Controller('seguridad/mfa/ingreso')
export class IngresosMfaController {
  constructor(private readonly servicio: IngresosMfaService) {}

  @Get()
  estado(@Req() peticion: Request): Promise<EstadoIngresoMfa> {
    return this.servicio.estado(peticionMfaDe(peticion));
  }

  @Post('totp')
  @HttpCode(200)
  nuevoTotp(
    @Req() peticion: Request,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<RegistroTotpCuenta> {
    respuesta.setHeader('Cache-Control', 'no-store');
    return this.servicio.nuevoTotp(peticionMfaDe(peticion));
  }

  @Post('totp/confirmar')
  @HttpCode(200)
  async confirmarTotp(
    @Body() solicitud: CodigoMfaDto,
    @Req() peticion: Request,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<RespuestaAccesoMfa> {
    return responderAcceso(
      respuesta,
      await this.servicio.confirmarTotp(peticionMfaDe(peticion), solicitud.codigo),
    );
  }

  @Post('passkeys/opciones-registro')
  @HttpCode(200)
  opcionesRegistro(@Req() peticion: Request) {
    return this.servicio.opcionesRegistro(peticionMfaDe(peticion));
  }

  @Post('passkeys/registro')
  @HttpCode(200)
  async registrarPasskey(
    @Body() solicitud: RespuestaPasskeyDto,
    @Req() peticion: Request,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<RespuestaAccesoMfa> {
    return responderAcceso(
      respuesta,
      await this.servicio.registrarPasskey(peticionMfaDe(peticion), solicitud.respuesta),
    );
  }

  @Post('totp/verificar')
  @HttpCode(200)
  async verificarTotp(
    @Body() solicitud: CodigoMfaDto,
    @Req() peticion: Request,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<RespuestaAccesoMfa> {
    return responderAcceso(
      respuesta,
      await this.servicio.verificarTotp(peticionMfaDe(peticion), solicitud.codigo),
    );
  }

  @Post('passkeys/opciones')
  @HttpCode(200)
  opcionesAutenticacion(@Req() peticion: Request) {
    return this.servicio.opcionesAutenticacion(peticionMfaDe(peticion));
  }

  @Post('passkeys/verificar')
  @HttpCode(200)
  async verificarPasskey(
    @Body() solicitud: RespuestaPasskeyDto,
    @Req() peticion: Request,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<RespuestaAccesoMfa> {
    return responderAcceso(
      respuesta,
      await this.servicio.verificarPasskey(peticionMfaDe(peticion), solicitud.respuesta),
    );
  }

  @Post('recuperacion')
  @HttpCode(200)
  async usarCodigo(
    @Body() solicitud: CodigoMfaDto,
    @Req() peticion: Request,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<RespuestaAccesoMfa> {
    return responderAcceso(
      respuesta,
      await this.servicio.usarCodigo(peticionMfaDe(peticion), solicitud.codigo),
    );
  }
}
