export const CORREO_TRANSACCIONAL = Symbol('CORREO_TRANSACCIONAL');

export interface MensajeTransaccional {
  destinatario: string;
  asunto: string;
  texto: string;
  claveIdempotencia?: string;
}

export interface CorreoTransaccional {
  enviar(mensaje: MensajeTransaccional): Promise<void>;
}

export const MENSAJE_CORREO_NO_CONFIGURADO =
  'No hay un proveedor de correo transaccional configurado. El proveedor real sigue pendiente (D84, D144).';
export const MENSAJE_DESTINATARIO_NO_VALIDO = 'El destinatario del correo no es válido.';
export const MENSAJE_BUZON_SOLO_LOCAL =
  'El buzón local de correo solo se puede usar con NODE_ENV en "development" o "test".';
export const MENSAJE_CANAL_DESCONOCIDO =
  'CORREO_CUENTAS_CANAL solo admite "buzon_local" o quedar vacío mientras no haya proveedor real.';

export class ErrorCorreoTransaccional extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = 'ErrorCorreoTransaccional';
  }
}

const PATRON_DESTINATARIO = /^[^@\s<>"',;]+@[^@\s<>"',;]+$/;

export function esDestinatarioValido(destinatario: string): boolean {
  return (
    destinatario.length >= 3 && destinatario.length <= 254 && PATRON_DESTINATARIO.test(destinatario)
  );
}

export class CorreoNoConfigurado implements CorreoTransaccional {
  enviar(): Promise<void> {
    return Promise.reject(new ErrorCorreoTransaccional(MENSAJE_CORREO_NO_CONFIGURADO));
  }
}
