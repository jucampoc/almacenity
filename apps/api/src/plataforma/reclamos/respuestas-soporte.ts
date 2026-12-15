import { ConflictException, ForbiddenException } from '@nestjs/common';
import { CODIGO_REAUTENTICACION_PENDIENTE } from '@almacenity/tipos';

export const MENSAJE_REAUTENTICACION_PENDIENTE =
  'Confirma que eres tú con tu segundo factor antes de decidir.';

export function conflicto(mensaje: string, impedimento: string | null): ConflictException {
  return new ConflictException({
    statusCode: 409,
    message: mensaje,
    error: 'Conflict',
    impedimento,
  });
}

export function reautenticacionPendiente(): ForbiddenException {
  return new ForbiddenException({
    statusCode: 403,
    message: MENSAJE_REAUTENTICACION_PENDIENTE,
    error: 'Forbidden',
    codigo: CODIGO_REAUTENTICACION_PENDIENTE,
  });
}
