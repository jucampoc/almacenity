import { PARAMETRO_EMPRESA_ENLACE } from '@almacenity/tipos';
import type { PropositoEnlaceCuenta } from '../../generated/prisma/client';
import type { MensajeTransaccional } from '../../comun/correo/correo-transaccional';

export const MENSAJE_ENLACE_NO_VALIDO =
  'El enlace no es válido o ya venció. Solicita uno nuevo si lo necesitas.';
export const MENSAJE_CORREO_PAUSADO =
  'El envío de correos está en pausa por pedido del proveedor. No se creó ningún enlace ni código: inténtalo más tarde.';
export const MENSAJE_ENVIO_NO_DISPONIBLE =
  'No se pudo enviar el correo en este momento. Intenta de nuevo más tarde.';

export const MENSAJE_BASE_NO_PERMITIDA = 'La dirección base del enlace no es válida.';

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
  registro_cliente: {
    asunto: 'Confirma tu correo para crear tu cuenta en Almacenity',
    accion:
      'Para confirmar este correo, elegir tu contraseña y crear tu cuenta de cliente, abre este enlace:',
    vigencia: 'El enlace vence en 30 minutos y solo se puede usar una vez.',
  },
  migracion_cuenta: {
    asunto: 'Confirma tu correo para seguir usando tu cuenta de Almacenity',
    accion:
      'Tu cuenta y tu historial no cambian. Para confirmar este correo y elegir la contraseña de tu acceso nuevo, abre el enlace de abajo. Después entrarás con el código de tu empresa, este correo y esa contraseña, y ya no podrás entrar con tu teléfono:',
    vigencia: 'El enlace vence a las 72 horas y solo se puede usar una vez.',
  },
  recuperacion_cuenta: {
    asunto: 'Se aprobó la recuperación de tu cuenta de Almacenity',
    accion:
      'El soporte de Almacenity aprobó la recuperación que pediste. Para elegir una contraseña nueva y terminarla, abre el enlace de abajo. Después entrarás con el código de tu empresa y tu correo de acceso, y ya no podrás entrar con tu teléfono:',
    vigencia:
      'El enlace vence en una hora y solo se puede usar una vez. Si vence, tendrás que pedir la recuperación de nuevo.',
  },
};

const EQUIPO_LOCAL = /^(localhost|.+\.localhost|127\.0\.0\.1|\[::1\])$/;

function esSegura(url: URL): boolean {
  return url.protocol === 'https:' || (url.protocol === 'http:' && EQUIPO_LOCAL.test(url.hostname));
}

export function enlaceConToken(
  base: string,
  token: string,
  origenPermitido: string | null,
): string {
  const url = new URL(base);
  if (url.hash !== '' || !esSegura(url) || url.origin !== origenPermitido) {
    throw new Error(MENSAJE_BASE_NO_PERMITIDA);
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

export type AvisoCuenta =
  | 'cambio_correo_solicitado'
  | 'correo_cambiado'
  | 'registro_existente'
  | 'perfil_separado'
  | 'perfil_recibido'
  | 'perfil_vinculado'
  | 'codigo_recuperacion_usado'
  | 'codigos_recuperacion_regenerados'
  | 'correo_recuperacion_agregado'
  | 'correo_recuperacion_cambiado'
  | 'google_vinculado'
  | 'google_desvinculado'
  | 'google_retirado'
  | 'contrasena_cambiada'
  | 'contrasena_cambiada_sin_google'
  | 'recuperacion_solicitada'
  | 'recuperacion_no_disponible'
  | 'cuenta_recuperada'
  | 'direccion_no_disponible';

const AVISOS: Record<AvisoCuenta, { asunto: string; texto: string }> = {
  cambio_correo_solicitado: {
    asunto: 'Se pidió cambiar el correo de acceso de tu cuenta de Almacenity',
    texto:
      'Se pidió cambiar el correo de acceso de tu cuenta. Tu correo actual seguirá siendo el de acceso hasta que se confirme el correo nuevo. Si no fuiste tú, cambia tu contraseña y avisa al Administrador de tu empresa.',
  },
  correo_cambiado: {
    asunto: 'El correo de acceso de tu cuenta de Almacenity cambió',
    texto:
      'El correo de acceso de tu cuenta cambió y desde ahora no podrás entrar con el correo anterior. Si no fuiste tú, avisa al Administrador de tu empresa.',
  },
  registro_existente: {
    asunto: 'Alguien intentó crear una cuenta con tu correo en Almacenity',
    texto:
      'Alguien intentó crear una cuenta de cliente con este correo en una tienda donde ya tienes una cuenta. No se creó ninguna cuenta nueva y la tuya no cambió. Si fuiste tú, vuelve a la compra, inicia sesión con este correo (o pide restablecer tu contraseña) y completa tus datos antes de confirmar el pedido. Si no fuiste tú, puedes ignorar este mensaje.',
  },
  perfil_separado: {
    asunto: 'Un perfil de cliente se separó de tu cuenta de Almacenity',
    texto:
      'El soporte de Almacenity completó una corrección y un perfil de cliente ya no está vinculado a tu cuenta. Tu cuenta sigue funcionando. Si no esperabas este cambio, escribe al soporte: una corrección completada no se deshace, se revisa como un caso nuevo.',
  },
  perfil_recibido: {
    asunto: 'Un perfil de cliente se vinculó a tu cuenta de Almacenity',
    texto:
      'El soporte de Almacenity completó una corrección y un perfil de cliente quedó vinculado a tu cuenta. Si no esperabas este cambio, escribe al soporte: una corrección completada no se deshace, se revisa como un caso nuevo.',
  },
  perfil_vinculado: {
    asunto: 'Un perfil de cliente se vinculó a tu cuenta de Almacenity',
    texto:
      'El soporte de Almacenity aprobó un reclamo y un perfil de cliente quedó vinculado a tu cuenta. Si no esperabas este cambio, escribe al soporte: un vínculo completado no se deshace, se revisa como un caso nuevo.',
  },
  codigo_recuperacion_usado: {
    asunto: 'Se usó un código de recuperación de tu cuenta de Almacenity',
    texto:
      'Se usó un código de recuperación para confirmar tu identidad. Ese código ya no sirve y se entregó uno nuevo en pantalla para reemplazarlo; los demás siguen vigentes. Si no fuiste tú, cambia tu contraseña, genera códigos nuevos en «Seguridad de la cuenta» y avisa al Administrador de tu empresa.',
  },
  codigos_recuperacion_regenerados: {
    asunto: 'Se generaron códigos de recuperación nuevos en tu cuenta de Almacenity',
    texto:
      'Se generó una lista nueva de códigos de recuperación y los anteriores ya no sirven. Si no fuiste tú, cambia tu contraseña, genera otra lista en «Seguridad de la cuenta» y avisa al Administrador de tu empresa.',
  },
  correo_recuperacion_agregado: {
    asunto: 'Se agregó un correo de recuperación a tu cuenta de Almacenity',
    texto:
      'Se verificó un correo de recuperación nuevo en tu cuenta. No podrá usarse para recuperarla durante las próximas 24 horas. Si no fuiste tú, entra cuanto antes, cambia tu contraseña, reemplaza ese correo en «Correo de acceso» y avisa al Administrador de tu empresa.',
  },
  correo_recuperacion_cambiado: {
    asunto: 'Cambió un correo de recuperación de tu cuenta de Almacenity',
    texto:
      'Se verificó un correo de recuperación nuevo en reemplazo de otro. El nuevo no podrá usarse para recuperar tu cuenta durante las próximas 24 horas. Si no fuiste tú, entra cuanto antes, cambia tu contraseña, reemplaza ese correo en «Correo de acceso» y avisa al Administrador de tu empresa.',
  },
  google_vinculado: {
    asunto: 'Se vinculó Google a tu cuenta de Almacenity',
    texto:
      'Se vinculó una cuenta de Google como otra forma de entrar a tu cuenta y se cerraron las demás sesiones. Tu correo y tu contraseña siguen funcionando. Si no fuiste tú, restablece tu contraseña con «Olvidé mi contraseña», que también quita el vínculo, y avisa al Administrador de tu empresa.',
  },
  google_desvinculado: {
    asunto: 'Se desvinculó Google de tu cuenta de Almacenity',
    texto:
      'Ya no se puede entrar a tu cuenta con Google y se cerraron las demás sesiones. Tu correo y tu contraseña siguen funcionando. Si no fuiste tú, restablece tu contraseña con «Olvidé mi contraseña» y avisa al Administrador de tu empresa.',
  },
  google_retirado: {
    asunto: 'Se restableció tu contraseña y se desvinculó Google de tu cuenta de Almacenity',
    texto:
      'Al restablecer tu contraseña quitamos el vínculo con Google y cerramos las sesiones abiertas. Entra con tu correo y tu contraseña nueva; después puedes volver a vincular Google. Si no fuiste tú, avisa de inmediato al Administrador de tu empresa.',
  },
  contrasena_cambiada: {
    asunto: 'La contraseña de tu cuenta de Almacenity cambió',
    texto:
      'Se cambió la contraseña desde tu cuenta y cerramos todas las sesiones abiertas. Entra con tu contraseña nueva. Si no fuiste tú, restablece tu contraseña con «Olvidé mi contraseña» y avisa de inmediato al Administrador de tu empresa.',
  },
  contrasena_cambiada_sin_google: {
    asunto: 'La contraseña de tu cuenta de Almacenity cambió y se desvinculó Google',
    texto:
      'Se cambió la contraseña desde tu cuenta, quitamos el vínculo con Google y cerramos todas las sesiones abiertas. Entra con tu correo y tu contraseña nueva; después puedes volver a vincular Google. Si no fuiste tú, restablece tu contraseña con «Olvidé mi contraseña» y avisa de inmediato al Administrador de tu empresa.',
  },
  recuperacion_solicitada: {
    asunto: 'Se pidió recuperar tu cuenta de Almacenity',
    texto:
      'Se pidió recuperar tu cuenta y quedó en revisión del soporte de Almacenity. Tu acceso no ha cambiado. Si no fuiste tú, entra cuanto antes y cambia tu contraseña: eso detiene la recuperación. Avisa también al Administrador de tu empresa.',
  },
  recuperacion_no_disponible: {
    asunto: 'No se puede recuperar tu cuenta de Almacenity con este correo',
    texto:
      'Se pidió recuperar tu cuenta con este correo. Eres la única persona que administra la empresa y este correo no cumple las condiciones para recuperarla, así que no se abrió ninguna solicitud. Tu acceso actual no cambia. Si todavía puedes entrar, revisa «Correo de acceso». Si no fuiste tú, cambia tu contraseña.',
  },
  cuenta_recuperada: {
    asunto: 'Se recuperó tu cuenta de Almacenity',
    texto:
      'Se completó la recuperación de tu cuenta: cambió la contraseña, se retiraron los factores de verificación y el vínculo con Google si los había, y se cerraron todas las sesiones. Si no fuiste tú, avisa de inmediato al soporte de Almacenity y al Administrador de tu empresa.',
  },
  direccion_no_disponible: {
    asunto: 'No se pudo usar tu correo en Almacenity',
    texto:
      'Alguien pidió usar este correo en una empresa de Almacenity y ahí no está disponible para eso. No se creó ni cambió nada. Si fuiste tú, usa otra dirección. Si no fuiste tú, puedes ignorar este mensaje.',
  },
};

export function componerCodigoCorreoRecuperacion(
  destinatario: string,
  codigo: string,
): MensajeTransaccional {
  return {
    destinatario,
    asunto: 'Verifica tu correo de recuperación en Almacenity',
    texto: [
      'Hola:',
      '',
      `Tu código para verificar este correo como correo de recuperación es ${codigo}.`,
      'Vence en 10 minutos y solo sirve una vez. No lo compartas. Si no esperabas este correo, ignóralo: sin el código no cambia nada.',
    ].join('\n'),
  };
}

export function componerCodigoRecuperacionCuenta(
  destinatario: string,
  codigo: string,
): MensajeTransaccional {
  return {
    destinatario,
    asunto: 'Tu código para recuperar tu cuenta de Almacenity',
    texto: [
      'Hola:',
      '',
      `Tu código para pedir la recuperación de tu cuenta es ${codigo}.`,
      'Vence en 10 minutos y solo sirve una vez. No lo compartas: el soporte de Almacenity nunca te lo pedirá. Si no pediste recuperar tu cuenta, ignora este mensaje: sin el código no cambia nada.',
    ].join('\n'),
  };
}

export function componerCodigoReclamo(destinatario: string, codigo: string): MensajeTransaccional {
  return {
    destinatario,
    asunto: 'Tu código para reclamar tu perfil de cliente en Almacenity',
    texto: [
      'Hola:',
      '',
      `Tu código para vincular tu perfil de cliente a tu cuenta es ${codigo}.`,
      'Vence en 10 minutos y solo sirve una vez. Quien lo use verá los pedidos de ese perfil: no lo compartas. Si no pediste reclamar un perfil, ignora este mensaje.',
    ].join('\n'),
  };
}

export function componerCodigoSeparacion(
  destinatario: string,
  codigo: string,
): MensajeTransaccional {
  return {
    destinatario,
    asunto: 'Confirma que quieres separar tu perfil de cliente en Almacenity',
    texto: [
      'Hola:',
      '',
      `Tu código para confirmar la solicitud es ${codigo}.`,
      'Vence en 10 minutos y solo sirve una vez. Si el soporte la ejecuta, tu cuenta dejará de ver ese perfil y sus pedidos. Si no lo pediste, ignora este mensaje y cambia tu contraseña: sin el código no cambia nada.',
    ].join('\n'),
  };
}

export function componerCodigoPruebaCobros(
  destinatario: string,
  codigo: string,
): MensajeTransaccional {
  return {
    destinatario,
    asunto: 'Prueba del correo de cobros de Almacenity',
    texto: [
      'Hola:',
      '',
      `Tu código para confirmar la prueba es ${codigo}.`,
      'Vence en 10 minutos y solo sirve una vez. Al confirmarlo en el panel queda constancia de que el correo llega y se pueden registrar suscripciones y cobros. Si no lo pediste, ignora este mensaje.',
    ].join('\n'),
  };
}

export function componerAvisoCuenta(
  aviso: AvisoCuenta,
  destinatario: string,
): MensajeTransaccional {
  const plantilla = AVISOS[aviso];
  return {
    destinatario,
    asunto: plantilla.asunto,
    texto: ['Hola:', '', plantilla.texto].join('\n'),
  };
}

export function baseDeEnlaceCentral(origen: string, ruta: string, codigoEmpresa: string): string {
  const url = new URL(ruta, origen);
  url.searchParams.set(PARAMETRO_EMPRESA_ENLACE, codigoEmpresa);
  return url.toString();
}
