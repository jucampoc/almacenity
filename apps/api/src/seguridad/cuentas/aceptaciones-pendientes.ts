import { ConflictException } from '@nestjs/common';
import { CODIGO_ACEPTACIONES_PENDIENTES, type TextoLegal } from '@almacenity/tipos';
import { MENSAJE_ACEPTACIONES_PENDIENTES, MENSAJE_TEXTOS_CAMBIARON } from './mensajes-cuentas';

export class AceptacionesPendientes extends ConflictException {
  constructor(textos: TextoLegal[], cambiaron: boolean) {
    super({
      statusCode: 409,
      message: cambiaron ? MENSAJE_TEXTOS_CAMBIARON : MENSAJE_ACEPTACIONES_PENDIENTES,
      error: 'Conflict',
      codigo: CODIGO_ACEPTACIONES_PENDIENTES,
      textos,
    });
  }
}
