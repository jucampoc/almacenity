import type { PropositoEnlaceCuenta } from '../../generated/prisma/client';
import type { MensajeTransaccional } from '../../comun/correo/correo-transaccional';

export const MENSAJE_ENLACE_NO_VALIDO =
  'El enlace no es válido o ya venció. Solicita uno nuevo si lo necesitas.';
export const MENSAJE_ENVIO_NO_DISPONIBLE =
  'No se pudo enviar el correo en este momento. Intenta de nuevo más tarde.';

interface Plantilla {
  asunto: string;
  accion: string;
  vigencia: string;
}

const PLANTILLAS: Record<PropositoEnlaceCuenta, Plantilla> = {
  invitacion_primer_administrador: {
    asunto: 'Invitación para administrar tu empresa en Almacenity',
    accion:
      'Para aceptar la invitación, confirmar este correo y configurar tu acceso, abre este enlace:',
    vigencia: 'El enlace vence a las 24 horas y solo se puede usar una vez.',
  },
  invitacion_empleado: {
    asunto: 'Invitación a Almacenity',
    accion:
      'Para aceptar la invitación, confirmar este correo y elegir tu contraseña, abre este enlace:',
    vigencia: 'El enlace vence a las 72 horas y solo se puede usar una vez.',
  },
  restablecimiento_contrasena: {
    asunto: 'Restablece tu contraseña de Almacenity',
    accion: 'Para elegir una contraseña nueva, abre este enlace:',
    vigencia: 'El enlace vence en una hora y solo se puede usar una vez.',
  },
  cambio_correo: {
    asunto: 'Confirma tu nuevo correo de Almacenity',
    accion: 'Para confirmar este correo como tu nuevo correo de acceso, abre este enlace:',
    vigencia:
      'El enlace vence en una hora y solo se puede usar una vez. Hasta confirmarlo, tu correo actual no cambia.',
  },
};

export function enlaceConToken(base: string, token: string): string {
  const url = new URL(base);
  if (url.hash !== '' || (url.protocol !== 'https:' && url.protocol !== 'http:')) {
    throw new Error('La dirección base del enlace no es válida.');
  }
  url.hash = token;
  return url.toString();
}

export function componerMensajeEnlace(
  proposito: PropositoEnlaceCuenta,
  destinatario: string,
  enlace: string,
): MensajeTransaccional {
  const plantilla = PLANTILLAS[proposito];
  return {
    destinatario,
    asunto: plantilla.asunto,
    texto: [
      'Hola:',
      '',
      plantilla.accion,
      '',
      enlace,
      '',
      plantilla.vigencia,
      'Si no esperabas este correo, ignóralo. Almacenity nunca te pedirá tu contraseña por correo.',
    ].join('\n'),
  };
}
