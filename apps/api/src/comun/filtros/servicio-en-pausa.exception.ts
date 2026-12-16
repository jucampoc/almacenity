import { ServiceUnavailableException } from '@nestjs/common';

export class ServicioEnPausaException extends ServiceUnavailableException {
  constructor(
    mensaje: string,
    readonly reintentarEnSegundos: number,
  ) {
    super(mensaje);
  }
}
