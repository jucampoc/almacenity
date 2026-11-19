import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import webpush from 'web-push';

const TTL_SEGUNDOS = 12 * 60 * 60;
const ESPERA_MAXIMA_MS = 10_000;
const AUDIENCIA_VALIDACION = 'https://fcm.googleapis.com';

export interface DestinoPush {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface CredencialesVapid {
  subject: string;
  publicKey: string;
  privateKey: string;
}

export class ErrorProveedorPush extends Error {
  constructor(
    readonly estado: number | null,
    mensaje: string,
  ) {
    super(mensaje);
    this.name = 'ErrorProveedorPush';
  }
}

export abstract class ProveedorPush {
  abstract clavePublica(): string | null;
  abstract enviar(destino: DestinoPush, carga: string): Promise<void>;
}

export function leerCredencialesVapid(
  configuracion: ConfigService,
  registro: Logger,
): CredencialesVapid | null {
  const publicKey = configuracion.get<string>('VAPID_CLAVE_PUBLICA')?.trim() ?? '';
  const privateKey = configuracion.get<string>('VAPID_CLAVE_PRIVADA')?.trim() ?? '';
  const subject = configuracion.get<string>('VAPID_CONTACTO')?.trim() ?? '';
  if (!publicKey && !privateKey && !subject) {
    return null;
  }
  if (!publicKey || !privateKey || !subject) {
    registro.warn(
      'Notificaciones push desactivadas: faltan VAPID_CLAVE_PUBLICA, VAPID_CLAVE_PRIVADA o VAPID_CONTACTO',
    );
    return null;
  }
  try {
    webpush.getVapidHeaders(AUDIENCIA_VALIDACION, subject, publicKey, privateKey, 'aes128gcm');
  } catch {
    registro.warn('Notificaciones push desactivadas: las credenciales VAPID no son válidas');
    return null;
  }
  return { subject, publicKey, privateKey };
}

@Injectable()
export class ProveedorWebPush extends ProveedorPush {
  private readonly credenciales: CredencialesVapid | null;

  constructor(configuracion: ConfigService) {
    super();
    this.credenciales = leerCredencialesVapid(configuracion, new Logger(ProveedorWebPush.name));
  }

  clavePublica(): string | null {
    return this.credenciales?.publicKey ?? null;
  }

  async enviar(destino: DestinoPush, carga: string): Promise<void> {
    if (!this.credenciales) {
      throw new ErrorProveedorPush(null, 'Notificaciones push sin configurar');
    }
    try {
      await webpush.sendNotification(
        { endpoint: destino.endpoint, keys: { p256dh: destino.p256dh, auth: destino.auth } },
        carga,
        {
          vapidDetails: this.credenciales,
          TTL: TTL_SEGUNDOS,
          urgency: 'high',
          timeout: ESPERA_MAXIMA_MS,
        },
      );
    } catch (error) {
      if (error instanceof webpush.WebPushError) {
        throw new ErrorProveedorPush(error.statusCode, error.message);
      }
      throw new ErrorProveedorPush(null, error instanceof Error ? error.message : String(error));
    }
  }
}
