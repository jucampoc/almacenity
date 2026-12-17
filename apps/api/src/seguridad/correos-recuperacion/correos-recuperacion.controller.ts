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
import type { Response } from 'express';
import type { EstadoCorreosRecuperacion, RespuestaSolicitudEnviada } from '@almacenity/tipos';
import {
  IdentificadorLimite,
  LimiteOperacion,
} from '../../comun/decoradores/limite-operacion.decorator';
import { SoloSesion } from '../../comun/decoradores/solo-sesion.decorator';
import { MENSAJE_SESION_INVALIDA } from '../../comun/mensajes';
import type { SolicitudAutenticada } from '../../comun/tipos/solicitud-autenticada';
import { peticionMfaDe } from '../mfa/contexto-mfa.service';
import { reautenticacionDe } from '../mfa/dto/mfa.dto';
import type { SesionMfaActual } from '../mfa/gestion-mfa.service';
import { CorreosRecuperacionService } from './correos-recuperacion.service';
import {
  ConfirmarCorreoRecuperacionDto,
  CorreoRecuperacionDto,
} from './dto/correos-recuperacion.dto';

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
@LimiteOperacion('credenciales_propias')
@IdentificadorLimite('cuenta')
@Controller('seguridad/correos-recuperacion')
export class CorreosRecuperacionController {
  constructor(private readonly servicio: CorreosRecuperacionService) {}

  @Get()
  estado(
    @Req() peticion: SolicitudAutenticada,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<EstadoCorreosRecuperacion> {
    respuesta.setHeader('Cache-Control', 'no-store');
    return this.servicio.estado(actualDe(peticion));
  }

  @Post()
  @HttpCode(202)
  solicitar(
    @Body() solicitud: CorreoRecuperacionDto,
    @Req() peticion: SolicitudAutenticada,
  ): Promise<RespuestaSolicitudEnviada> {
    return this.servicio.solicitar(actualDe(peticion), {
      correo: solicitud.correo,
      reemplazaId: solicitud.reemplazaId,
      contrasena: solicitud.contrasena,
      reautenticacion: solicitud.reautenticacion
        ? reautenticacionDe(solicitud.reautenticacion)
        : undefined,
    });
  }

  @Post('confirmar')
  @HttpCode(200)
  confirmar(
    @Body() solicitud: ConfirmarCorreoRecuperacionDto,
    @Req() peticion: SolicitudAutenticada,
  ): Promise<RespuestaSolicitudEnviada> {
    return this.servicio.confirmar(actualDe(peticion), solicitud.codigo);
  }
}
