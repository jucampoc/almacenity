export interface MensajeVerificacion {
  destinatario: string;
  enlace: string;
}

export interface CanalCorreoOperadores {
  enviarVerificacion(mensaje: MensajeVerificacion): Promise<void>;
}

export const MENSAJE_CANAL_NO_CONFIGURADO =
  'No hay un canal de correo configurado para verificar operadores. Configura el buzón local de desarrollo; en producción falta la integración real de envío (D31).';
export const MENSAJE_ENVIO_FALLIDO = 'No se pudo enviar el correo de verificación.';
export const MENSAJE_DESTINATARIO_INVALIDO = 'El destinatario del correo no es válido.';
export const MENSAJE_CONFIGURACION_INVALIDA =
  'La configuración del buzón local de correo no es válida.';

export class ErrorCanalCorreo extends Error {
  constructor(
    mensaje: string,
    readonly codigo?: string,
  ) {
    super(codigo ? `${mensaje} Código: ${codigo}.` : mensaje);
    this.name = 'ErrorCanalCorreo';
  }
}

const PATRON_DESTINATARIO = /^[^@\s<>"',;]+@[^@\s<>"',;]+$/;

export function esDestinatarioValido(destinatario: string): boolean {
  return destinatario.length <= 254 && PATRON_DESTINATARIO.test(destinatario);
}

export function validarDestinatario(destinatario: string): void {
  if (!esDestinatarioValido(destinatario)) {
    throw new ErrorCanalCorreo(MENSAJE_DESTINATARIO_INVALIDO);
  }
}

export class CanalSimulado implements CanalCorreoOperadores {
  readonly enviados: MensajeVerificacion[] = [];

  enviarVerificacion(mensaje: MensajeVerificacion): Promise<void> {
    if (!esDestinatarioValido(mensaje.destinatario)) {
      return Promise.reject(new ErrorCanalCorreo(MENSAJE_DESTINATARIO_INVALIDO));
    }
    this.enviados.push({ destinatario: mensaje.destinatario, enlace: mensaje.enlace });
    return Promise.resolve();
  }
}

export class CanalNoConfigurado implements CanalCorreoOperadores {
  enviarVerificacion(): Promise<void> {
    return Promise.reject(new ErrorCanalCorreo(MENSAJE_CANAL_NO_CONFIGURADO));
  }
}
