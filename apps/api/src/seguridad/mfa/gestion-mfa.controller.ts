import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import type { Response } from 'express';
import type { EstadoMfaCuenta, RegistroTotpCuenta, RespuestaAccesoMfa } from '@almacenity/tipos';
import { MENSAJE_SESION_INVALIDA } from '../../comun/mensajes';
import { SoloSesion } from '../../comun/decoradores/solo-sesion.decorator';
import type { SolicitudAutenticada } from '../../comun/tipos/solicitud-autenticada';
import { VALIDAR_ID } from '../../comun/validacion/validar-id';
import { peticionMfaDe } from './contexto-mfa.service';
import {
  CodigoMfaDto,
  ConReautenticacionDto,
  reautenticacionDe,
  RespuestaPasskeyDto,
} from './dto/mfa.dto';
import { GestionMfaService, type SesionMfaActual } from './gestion-mfa.service';
import { responderAcceso } from './ingresos-mfa.controller';
import {
  IdentificadorLimite,
  LimiteOperacion,
} from '../../comun/decoradores/limite-operacion.decorator';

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

@SoloSesion()
@LimiteOperacion('mfa')
@IdentificadorLimite('cuenta')
@Controller('seguridad/mfa')
export class GestionMfaController {
  constructor(private readonly servicio: GestionMfaService) {}

  @Get()
  estado(@Req() peticion: SolicitudAutenticada): Promise<EstadoMfaCuenta> {
    return this.servicio.estado(actualDe(peticion));
  }

  @Post('reautenticacion/opciones')
  @HttpCode(200)
  opcionesReautenticacion(@Req() peticion: SolicitudAutenticada) {
    return this.servicio.opcionesReautenticacion(actualDe(peticion));
  }

  @Post('totp')
  @HttpCode(200)
  nuevoTotp(
    @Body() solicitud: ConReautenticacionDto,
    @Req() peticion: SolicitudAutenticada,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<RegistroTotpCuenta> {
    respuesta.setHeader('Cache-Control', 'no-store');
    return this.servicio.nuevoTotp(
      actualDe(peticion),
      reautenticacionDe(solicitud.reautenticacion),
    );
  }

  @Post('totp/confirmar')
  @HttpCode(200)
  async confirmarTotp(
    @Body() solicitud: CodigoMfaDto,
    @Req() peticion: SolicitudAutenticada,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<RespuestaAccesoMfa> {
    return responderAcceso(
      respuesta,
      await this.servicio.confirmarTotp(actualDe(peticion), solicitud.codigo),
    );
  }

  @Post('totp/eliminar')
  @HttpCode(200)
  async eliminarTotp(
    @Body() solicitud: ConReautenticacionDto,
    @Req() peticion: SolicitudAutenticada,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<RespuestaAccesoMfa> {
    return responderAcceso(
      respuesta,
      await this.servicio.eliminarTotp(
        actualDe(peticion),
        reautenticacionDe(solicitud.reautenticacion),
      ),
    );
  }

  @Post('passkeys/opciones-registro')
  @HttpCode(200)
  opcionesRegistro(
    @Body() solicitud: ConReautenticacionDto,
    @Req() peticion: SolicitudAutenticada,
    @Res({ passthrough: true }) respuesta: Response,
  ) {
    respuesta.setHeader('Cache-Control', 'no-store');
    return this.servicio.opcionesRegistro(
      actualDe(peticion),
      reautenticacionDe(solicitud.reautenticacion),
    );
  }

  @Post('passkeys/registro')
  @HttpCode(200)
  async registrarPasskey(
    @Body() solicitud: RespuestaPasskeyDto,
    @Req() peticion: SolicitudAutenticada,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<RespuestaAccesoMfa> {
    return responderAcceso(
      respuesta,
      await this.servicio.registrarPasskey(actualDe(peticion), solicitud.respuesta),
    );
  }

  @Post('passkeys/:id/eliminar')
  @HttpCode(200)
  async eliminarPasskey(
    @Param('id', VALIDAR_ID) id: number,
    @Body() solicitud: ConReautenticacionDto,
    @Req() peticion: SolicitudAutenticada,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<RespuestaAccesoMfa> {
    return responderAcceso(
      respuesta,
      await this.servicio.eliminarPasskey(
        actualDe(peticion),
        id,
        reautenticacionDe(solicitud.reautenticacion),
      ),
    );
  }

  @Post('codigos-recuperacion')
  @HttpCode(200)
  async regenerarCodigos(
    @Body() solicitud: ConReautenticacionDto,
    @Req() peticion: SolicitudAutenticada,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<RespuestaAccesoMfa> {
    return responderAcceso(
      respuesta,
      await this.servicio.regenerarCodigos(
        actualDe(peticion),
        reautenticacionDe(solicitud.reautenticacion),
      ),
    );
  }
}
