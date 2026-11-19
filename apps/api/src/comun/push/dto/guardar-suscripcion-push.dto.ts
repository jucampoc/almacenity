import { IsDefined, IsString, Matches, MaxLength, ValidateBy } from 'class-validator';
import type {
  SolicitudEliminarSuscripcionPush,
  SolicitudGuardarSuscripcionPush,
} from '@almacenity/tipos';
import { MENSAJES_SUSCRIPCION_PUSH } from '../mensajes-push';

const SERVICIOS_PUSH = [
  /^fcm\.googleapis\.com$/,
  /(^|\.)push\.services\.mozilla\.com$/,
  /(^|\.)notify\.windows\.com$/,
  /(^|\.)push\.apple\.com$/,
];
const FORMATO_P256DH = /^[A-Za-z0-9_-]{80,100}={0,2}$/;
const FORMATO_AUTH = /^[A-Za-z0-9_-]{16,32}={0,2}$/;

export function esEndpointPush(valor: unknown): boolean {
  if (typeof valor !== 'string') {
    return false;
  }
  let direccion: URL;
  try {
    direccion = new URL(valor);
  } catch {
    return false;
  }
  return (
    direccion.protocol === 'https:' &&
    direccion.port === '' &&
    direccion.username === '' &&
    direccion.password === '' &&
    SERVICIOS_PUSH.some(function (servicio) {
      return servicio.test(direccion.hostname);
    })
  );
}

function EsEndpointPush() {
  return ValidateBy({
    name: 'esEndpointPush',
    validator: {
      validate: esEndpointPush,
      defaultMessage: function () {
        return MENSAJES_SUSCRIPCION_PUSH.endpointServicio;
      },
    },
  });
}

export class EliminarSuscripcionPushDto implements SolicitudEliminarSuscripcionPush {
  @MaxLength(2048, { message: MENSAJES_SUSCRIPCION_PUSH.endpointLongitud })
  @IsString({ message: MENSAJES_SUSCRIPCION_PUSH.endpointTexto })
  @IsDefined({ message: MENSAJES_SUSCRIPCION_PUSH.endpointObligatorio })
  endpoint: string;
}

export class GuardarSuscripcionPushDto implements SolicitudGuardarSuscripcionPush {
  @EsEndpointPush()
  @MaxLength(2048, { message: MENSAJES_SUSCRIPCION_PUSH.endpointLongitud })
  @IsString({ message: MENSAJES_SUSCRIPCION_PUSH.endpointTexto })
  @IsDefined({ message: MENSAJES_SUSCRIPCION_PUSH.endpointObligatorio })
  endpoint: string;

  @Matches(FORMATO_P256DH, { message: MENSAJES_SUSCRIPCION_PUSH.p256dhFormato })
  @IsString({ message: MENSAJES_SUSCRIPCION_PUSH.p256dhFormato })
  @IsDefined({ message: MENSAJES_SUSCRIPCION_PUSH.p256dhObligatoria })
  p256dh: string;

  @Matches(FORMATO_AUTH, { message: MENSAJES_SUSCRIPCION_PUSH.authFormato })
  @IsString({ message: MENSAJES_SUSCRIPCION_PUSH.authFormato })
  @IsDefined({ message: MENSAJES_SUSCRIPCION_PUSH.authObligatoria })
  auth: string;
}
