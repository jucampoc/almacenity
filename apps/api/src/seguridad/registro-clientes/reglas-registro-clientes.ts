import crypto from 'node:crypto';

export const VIGENCIA_CODIGO_REGISTRO_MS = 10 * 60_000;
export const MAXIMO_INTENTOS_CODIGO = 5;
export const MENSAJE_REGISTRO_SOLICITADO =
  'Si ese correo puede registrarse en esta tienda, te enviamos un código de verificación. Revisa tu correo; el código vence en 10 minutos.';
export const MENSAJE_CODIGO_NO_VALIDO =
  'El código no es válido o venció. Revisa el código o pide uno nuevo.';

const FORMATO_CODIGO = /^[0-9]{6}$/;

export function generarCodigoRegistro(): string {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
}

export function esFormatoCodigoRegistro(codigo: string): boolean {
  return FORMATO_CODIGO.test(codigo);
}

export function hashCodigoRegistro(empresaId: number, usuarioId: number, codigo: string): string {
  return crypto
    .createHash('sha256')
    .update(`${empresaId}:${usuarioId}:${codigo}`, 'utf8')
    .digest('hex');
}
