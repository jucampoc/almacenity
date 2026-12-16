import crypto from 'node:crypto';

export const VIGENCIA_CODIGO_REGISTRO_MS = 10 * 60_000;
export const MAXIMO_INTENTOS_CODIGO = 5;
export const MENSAJE_REGISTRO_SOLICITADO =
  'Si ese correo puede registrarse en esta tienda, te enviamos un enlace para confirmarlo. Revisa tu correo; el enlace vence en 30 minutos.';

export function generarCodigoRegistro(): string {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
}

export function hashCodigoRegistro(empresaId: number, usuarioId: number, codigo: string): string {
  return crypto
    .createHash('sha256')
    .update(`${empresaId}:${usuarioId}:${codigo}`, 'utf8')
    .digest('hex');
}
