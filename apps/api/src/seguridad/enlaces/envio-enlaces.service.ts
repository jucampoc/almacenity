import { Inject, Injectable, ServiceUnavailableException } from '@nestjs/common';
import type { PropositoEnlaceCuenta } from '../../generated/prisma/client';
import {
  CORREO_TRANSACCIONAL,
  CorreoNoConfigurado,
  ErrorCorreoTransaccional,
  type CorreoTransaccional,
} from '../../comun/correo/correo-transaccional';
import {
  componerAvisoCuenta,
  componerCodigoReclamo,
  componerCodigoRegistro,
  componerCodigoSeparacion,
  componerMensajeEnlace,
  enlaceConToken,
  MENSAJE_ENVIO_NO_DISPONIBLE,
  type AvisoCuenta,
} from './mensajes-enlaces';

export interface EnvioEnlace {
  proposito: PropositoEnlaceCuenta;
  destinatario: string;
  base: string;
  token: string;
}

export class AvisoNoEnviado extends ServiceUnavailableException {
  constructor(readonly reintentarEnSegundos?: number) {
    super(MENSAJE_ENVIO_NO_DISPONIBLE);
  }
}

@Injectable()
export class EnvioEnlacesService {
  constructor(@Inject(CORREO_TRANSACCIONAL) private readonly correo: CorreoTransaccional) {}

  disponible(): boolean {
    return !(this.correo instanceof CorreoNoConfigurado);
  }

  async enviar(envio: EnvioEnlace): Promise<void> {
    const mensaje = componerMensajeEnlace(
      envio.proposito,
      envio.destinatario,
      enlaceConToken(envio.base, envio.token),
    );
    try {
      await this.correo.enviar(mensaje);
    } catch {
      throw new ServiceUnavailableException(MENSAJE_ENVIO_NO_DISPONIBLE);
    }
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
      throw new AvisoNoEnviado(
        error instanceof ErrorCorreoTransaccional ? error.reintentarEnSegundos : undefined,
      );
    }
  }

  async enviarCodigoRegistro(destinatario: string, codigo: string): Promise<void> {
    try {
      await this.correo.enviar(componerCodigoRegistro(destinatario, codigo));
    } catch {
      throw new ServiceUnavailableException(MENSAJE_ENVIO_NO_DISPONIBLE);
    }
  }

  async enviarCodigoSeparacion(destinatario: string, codigo: string): Promise<void> {
    try {
      await this.correo.enviar(componerCodigoSeparacion(destinatario, codigo));
    } catch {
      throw new ServiceUnavailableException(MENSAJE_ENVIO_NO_DISPONIBLE);
    }
  }

  async enviarCodigoReclamo(destinatario: string, codigo: string): Promise<void> {
    try {
      await this.correo.enviar(componerCodigoReclamo(destinatario, codigo));
    } catch {
      throw new ServiceUnavailableException(MENSAJE_ENVIO_NO_DISPONIBLE);
    }
  }
}
