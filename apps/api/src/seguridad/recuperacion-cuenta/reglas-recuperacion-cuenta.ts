import { ConflictException } from '@nestjs/common';
import { CODIGO_GUARDADO_REQUERIDO, type PerfilRecuperacion } from '@almacenity/tipos';

export const PROPOSITO_RECUPERACION = 'recuperacion_cuenta';

export const MENSAJE_RECUPERACION_PEDIDA =
  'Si ese correo es un correo de recuperación disponible en esa empresa, le enviamos un código. Vence en 10 minutos.';
export const MENSAJE_RECUPERACION_EN_REVISION =
  'Recibimos tus pruebas. Dos personas del soporte de Almacenity revisarán la solicitud y, si la aprueban, te enviaremos un enlace a tu correo de recuperación.';
export const MENSAJE_RECUPERACION_NO_CONFIRMADA =
  'Los datos no son correctos o ya vencieron. Revísalos o pide un código nuevo.';
export const MENSAJE_CODIGO_GUARDADO_REQUERIDO =
  'Tu cuenta es administrativa: además del código que te enviamos, escribe uno de tus códigos de recuperación guardados.';
export const MENSAJE_INDEPENDENCIA_SIN_REGLA =
  'Eres la única persona que administra la empresa y todavía no hay una forma aprobada de comprobar que tu correo de recuperación es independiente de ella. Por eso esta recuperación no está disponible. Tu acceso actual no cambia.';

export function exigeCodigoGuardado(perfil: PerfilRecuperacion): boolean {
  return perfil !== 'empleado';
}

export function codigoGuardadoRequerido(): ConflictException {
  return new ConflictException({
    statusCode: 409,
    message: MENSAJE_CODIGO_GUARDADO_REQUERIDO,
    error: 'Conflict',
    codigo: CODIGO_GUARDADO_REQUERIDO,
  });
}
