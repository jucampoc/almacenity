import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import type { PropositoEnlaceCuenta } from '../../generated/prisma/client';
import { ServicioEnPausaException } from '../../comun/filtros/servicio-en-pausa.exception';
import { CorreoSalienteService } from '../../comun/correo/correo-saliente.service';
import {
  ErrorCorreoTransaccional,
  plazoDelProveedorMs,
  type AmbitoPlazo,
  type MensajeTransaccional,
  type ResultadoConsultaCorreo,
} from '../../comun/correo/correo-transaccional';
import { OrigenCentralService } from '../sesiones/origen-central.service';
import {
  componerAvisoCuenta,
  componerCodigoCorreoRecuperacion,
  componerCodigoPruebaCobros,
  componerCodigoReclamo,
  componerCodigoRecuperacionCuenta,
  componerCodigoSeparacion,
  componerMensajeEnlace,
  enlaceConToken,
  MENSAJE_CORREO_PAUSADO,
  MENSAJE_ENVIO_NO_DISPONIBLE,
  type AvisoCuenta,
} from './mensajes-enlaces';

export interface EnvioEnlace {
  proposito: PropositoEnlaceCuenta;
  destinatario: string;
  base: string;
  token: string;
  venceEn: Date;
}

export class AvisoNoEnviado extends ServiceUnavailableException {
  constructor(readonly reintentarEnSegundos?: number) {
    super(MENSAJE_ENVIO_NO_DISPONIBLE);
  }
}

export class ResultadoAvisoIncierto extends ServiceUnavailableException {
  constructor() {
    super(MENSAJE_ENVIO_NO_DISPONIBLE);
  }
}

function falloDelProveedor(error: unknown): AvisoNoEnviado | ResultadoAvisoIncierto {
  return error instanceof ErrorCorreoTransaccional
    ? new AvisoNoEnviado(error.reintentarEnSegundos)
    : new ResultadoAvisoIncierto();
}

function noDisponible(error: unknown, mensajeEnPausa: string): ServiceUnavailableException {
  const esperaMs = plazoDelProveedorMs(
    error instanceof ErrorCorreoTransaccional ? error.reintentarEnSegundos : undefined,
  );
  return esperaMs === null
    ? new ServiceUnavailableException(MENSAJE_ENVIO_NO_DISPONIBLE)
    : new ServicioEnPausaException(mensajeEnPausa, Math.ceil(esperaMs / 1000));
}

@Injectable()
export class EnvioEnlacesService {
  constructor(
    private readonly correo: CorreoSalienteService,
    private readonly origenes: OrigenCentralService,
  ) {}

  disponible(): boolean {
    return this.correo.disponible();
  }

  ambito(): AmbitoPlazo {
    return this.correo.ambito();
  }

  admiteConsulta(): boolean {
    return this.correo.admiteConsulta();
  }

  async exigirSinPausa(): Promise<void> {
    try {
      await this.correo.exigirSinPausa();
    } catch (error) {
      throw noDisponible(error, MENSAJE_CORREO_PAUSADO);
    }
  }

  async consultar(claveIdempotencia: string): Promise<ResultadoConsultaCorreo> {
    try {
      return await this.correo.consultar(claveIdempotencia);
    } catch (error) {
      throw falloDelProveedor(error);
    }
  }

  async enviar(envio: EnvioEnlace): Promise<void> {
    await this.entregar(
      componerMensajeEnlace(
        envio.proposito,
        envio.destinatario,
        enlaceConToken(envio.base, envio.token, this.origenes.origen?.origen ?? null),
      ),
      envio.venceEn,
    );
  }

  async avisar(
    aviso: AvisoCuenta,
    destinatario: string,
    claveIdempotencia?: string,
  ): Promise<void> {
    const mensaje = componerAvisoCuenta(aviso, destinatario);
    try {
      await this.correo.enviar(claveIdempotencia ? { ...mensaje, claveIdempotencia } : mensaje);
    } catch (error) {
      throw falloDelProveedor(error);
    }
  }

  enviarCodigoSeparacion(destinatario: string, codigo: string, venceEn: Date): Promise<void> {
    return this.entregar(componerCodigoSeparacion(destinatario, codigo), venceEn);
  }

  enviarCodigoCorreoRecuperacion(
    destinatario: string,
    codigo: string,
    venceEn: Date,
  ): Promise<void> {
    return this.entregar(componerCodigoCorreoRecuperacion(destinatario, codigo), venceEn);
  }

  enviarCodigoRecuperacionCuenta(
    destinatario: string,
    codigo: string,
    venceEn: Date,
  ): Promise<void> {
    return this.entregar(componerCodigoRecuperacionCuenta(destinatario, codigo), venceEn);
  }

  avisarDireccionNoDisponible(destinatario: string, venceEn: Date): Promise<void> {
    return this.entregar(componerAvisoCuenta('direccion_no_disponible', destinatario), venceEn);
  }

  enviarCodigoReclamo(destinatario: string, codigo: string, venceEn: Date): Promise<void> {
    return this.entregar(componerCodigoReclamo(destinatario, codigo), venceEn);
  }

  enviarCodigoPruebaCobros(destinatario: string, codigo: string, venceEn: Date): Promise<void> {
    return this.entregar(componerCodigoPruebaCobros(destinatario, codigo), venceEn);
  }

  private async entregar(mensaje: MensajeTransaccional, venceEn: Date): Promise<void> {
    try {
      await this.correo.enviar(mensaje, venceEn);
    } catch (error) {
      throw noDisponible(error, MENSAJE_ENVIO_NO_DISPONIBLE);
    }
  }
}
