import {
  ErrorCorreoTransaccional,
  esDestinatarioValido,
  MENSAJE_BUZON_SOLO_LOCAL,
  MENSAJE_DESTINATARIO_NO_VALIDO,
  type AmbitoCorreo,
  type CorreoTransaccional,
  type MensajeTransaccional,
} from './correo-transaccional';

export const ENTORNOS_BUZON_LOCAL = ['development', 'test'];
export const CAPACIDAD_BUZON_LOCAL = 100;
export const AMBITO_BUZON_LOCAL: AmbitoCorreo = {
  tipo: 'instancia',
  identificador: 'buzon_local',
};

export function exigirEntornoLocal(entorno: string | undefined): void {
  if (!entorno || !ENTORNOS_BUZON_LOCAL.includes(entorno)) {
    throw new ErrorCorreoTransaccional(MENSAJE_BUZON_SOLO_LOCAL);
  }
}

export class BuzonLocalCorreo implements CorreoTransaccional {
  readonly ambito = AMBITO_BUZON_LOCAL;
  private readonly recibidos: MensajeTransaccional[] = [];

  constructor(entorno: string | undefined) {
    exigirEntornoLocal(entorno);
  }

  enviar(mensaje: MensajeTransaccional): Promise<void> {
    if (!esDestinatarioValido(mensaje.destinatario)) {
      return Promise.reject(new ErrorCorreoTransaccional(MENSAJE_DESTINATARIO_NO_VALIDO));
    }
    this.recibidos.push({
      destinatario: mensaje.destinatario,
      asunto: mensaje.asunto,
      texto: mensaje.texto,
      ...(mensaje.claveIdempotencia && { claveIdempotencia: mensaje.claveIdempotencia }),
    });
    if (this.recibidos.length > CAPACIDAD_BUZON_LOCAL) {
      this.recibidos.splice(0, this.recibidos.length - CAPACIDAD_BUZON_LOCAL);
    }
    return Promise.resolve();
  }

  mensajes(): MensajeTransaccional[] {
    return this.recibidos.map(function (mensaje) {
      return { ...mensaje };
    });
  }

  vaciar(): void {
    this.recibidos.length = 0;
  }
}
