import crypto from 'node:crypto';

export const BYTES_TOKEN_VERIFICACION = 32;
export const LONGITUD_TOKEN_VERIFICACION = 43;
export const BYTES_HASH_TOKEN = 32;

const FORMATO_TOKEN = /^[A-Za-z0-9_-]{43}$/;
const FORMATO_HASH = /^[0-9a-f]{64}$/;

export function generarTokenVerificacion(): string {
  return crypto.randomBytes(BYTES_TOKEN_VERIFICACION).toString('base64url');
}

export function esFormatoDeToken(texto: string): boolean {
  return FORMATO_TOKEN.test(texto);
}

export function esFormatoDeHash(texto: string): boolean {
  return FORMATO_HASH.test(texto);
}

export function calcularHashToken(token: string): string {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

export function hashesCoinciden(esperado: string, recibido: string): boolean {
  if (
    esperado.length !== recibido.length ||
    !esFormatoDeHash(esperado) ||
    !esFormatoDeHash(recibido)
  ) {
    return false;
  }
  return crypto.timingSafeEqual(Buffer.from(esperado, 'hex'), Buffer.from(recibido, 'hex'));
}
