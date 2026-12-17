export const PROPOSITO_CORREO_RECUPERACION = 'correo_recuperacion';

export const MENSAJE_RECUPERACION_NO_APLICA =
  'Los correos de recuperación solo están disponibles para el personal de la empresa.';
export const MENSAJE_RECUPERACION_SESION_CENTRAL =
  'Para ver o cambiar tus correos de recuperación, entra con el código de tu empresa, tu correo y tu contraseña.';
export const MENSAJE_RECUPERACION_SIN_MFA =
  'Confirma tu identidad con una llave de acceso o con tu app de autenticación. Un código de recuperación no sirve para cambiar tus correos de recuperación.';
export const MENSAJE_RECUPERACION_CORREO_ACCESO =
  'El correo de recuperación debe ser distinto de tu correo de acceso.';
export const MENSAJE_RECUPERACION_REPETIDO = 'Ese correo ya es uno de tus correos de recuperación.';
export const MENSAJE_RECUPERACION_MAXIMO =
  'Ya tienes el máximo de correos de recuperación. Cambia uno de ellos.';
export const MENSAJE_RECUPERACION_INEXISTENTE =
  'El correo de recuperación que quieres cambiar ya no está vigente. Revisa la lista.';
export const MENSAJE_RECUPERACION_SOLICITADO =
  'Si esa dirección se puede usar, recibirá un código de seis dígitos que vence en 10 minutos. Mientras no lo confirmes, nada cambia.';
export const MENSAJE_RECUPERACION_NO_REGISTRADO = 'No se pudo registrar esa dirección. Usa otra.';
export const MENSAJE_RECUPERACION_CODIGO_NO_VALIDO =
  'El código no es válido o ya venció. Revisa el correo o pide uno nuevo.';
export const MENSAJE_RECUPERACION_VERIFICADO =
  'La dirección quedó verificada. Podrá usarse para recuperar tu cuenta dentro de 24 horas.';

export function enmascararCorreo(correo: string): string {
  const separador = correo.lastIndexOf('@');
  return `${correo.slice(0, Math.min(1, separador))}***${correo.slice(separador)}`;
}

export function situacionDe(
  correo: { disponibleDesde: Date; vigenteHasta: Date | null },
  ahora: Date,
): 'en_espera' | 'disponible' | 'saliente' {
  if (correo.vigenteHasta) {
    return 'saliente';
  }
  return correo.disponibleDesde > ahora ? 'en_espera' : 'disponible';
}
