import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

export const VARIABLE_CLAVE_MFA = 'PLATAFORMA_CLAVE_MFA';
export const MENSAJE_CLAVE_MFA_INVALIDA =
  'PLATAFORMA_CLAVE_MFA debe ser una clave aleatoria de 32 bytes en base64.';
export const MENSAJE_CLAVE_MFA_REQUERIDA =
  'En producción la plataforma necesita PLATAFORMA_CLAVE_MFA para proteger los secretos TOTP.';

const VERSION = 'v1';
const BYTES_CLAVE = 32;
const BYTES_IV = 12;

export function leerClaveMfa(valor: string | undefined): Buffer | null {
  const texto = (valor ?? '').trim();
  if (!texto) {
    return null;
  }
  const clave = Buffer.from(texto, 'base64');
  if (clave.length !== BYTES_CLAVE || clave.toString('base64') !== texto) {
    throw new Error(MENSAJE_CLAVE_MFA_INVALIDA);
  }
  return clave;
}

function contextoDe(operadorId: number): Buffer {
  return Buffer.from(`totp-operador:${operadorId}`, 'utf8');
}

export function cifrarSecreto(clave: Buffer, secreto: string, operadorId: number): string {
  return cifrarConContexto(clave, secreto, contextoDe(operadorId));
}

export function cifrarConContexto(clave: Buffer, secreto: string, contexto: Buffer): string {
  const iv = randomBytes(BYTES_IV);
  const cifrador = createCipheriv('aes-256-gcm', clave, iv);
  cifrador.setAAD(contexto);
  const cifrado = Buffer.concat([cifrador.update(secreto, 'utf8'), cifrador.final()]);
  const etiqueta = cifrador.getAuthTag();
  return [VERSION, iv, etiqueta, cifrado]
    .map(function (parte) {
      return typeof parte === 'string' ? parte : parte.toString('base64url');
    })
    .join('.');
}

export function descifrarSecreto(clave: Buffer, texto: string, operadorId: number): string {
  return descifrarConContexto(clave, texto, contextoDe(operadorId));
}

export function descifrarConContexto(clave: Buffer, texto: string, contexto: Buffer): string {
  const [version, iv, etiqueta, cifrado] = texto.split('.');
  if (version !== VERSION || !iv || !etiqueta || !cifrado) {
    throw new Error('Secreto cifrado inválido');
  }
  const descifrador = createDecipheriv('aes-256-gcm', clave, Buffer.from(iv, 'base64url'));
  descifrador.setAAD(contexto);
  descifrador.setAuthTag(Buffer.from(etiqueta, 'base64url'));
  return Buffer.concat([
    descifrador.update(Buffer.from(cifrado, 'base64url')),
    descifrador.final(),
  ]).toString('utf8');
}
