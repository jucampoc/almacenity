import { createHash, randomBytes } from 'node:crypto';
import type { IntentoCuenta } from '../limites-cuentas/limites-cuentas.service';
import type { OperacionLimitada } from '../limites-cuentas/reglas-limites-cuentas';

export const VARIABLE_CLAVE_MFA_CUENTAS = 'CUENTAS_CLAVE_MFA';
export const EMISOR_TOTP_CUENTA = 'Almacenity';
export const NOMBRE_SERVICIO_WEBAUTHN_CUENTA = 'Almacenity';
export const CABECERA_INGRESO = 'x-almacenity-mfa';

const FORMATO_TOKEN_INGRESO = /^([1-9]\d{0,9})\.([A-Za-z0-9_-]{43})$/;

export interface TokenIngresoLeido {
  empresaId: number;
  hash: string;
}

export function hashSha256(texto: string): string {
  return createHash('sha256').update(texto, 'utf8').digest('hex');
}

export function generarTokenIngreso(empresaId: number): string {
  return `${empresaId}.${randomBytes(32).toString('base64url')}`;
}

export function leerTokenIngreso(valor: unknown): TokenIngresoLeido | null {
  if (typeof valor !== 'string') {
    return null;
  }
  const partes = FORMATO_TOKEN_INGRESO.exec(valor);
  if (!partes) {
    return null;
  }
  const empresaId = Number(partes[1]);
  if (!Number.isSafeInteger(empresaId) || empresaId > 2_147_483_647) {
    return null;
  }
  return { empresaId, hash: hashSha256(valor) };
}

export function contextoCifradoTotp(empresaId: number, usuarioId: number): Buffer {
  return Buffer.from(`totp-cuenta:${empresaId}:${usuarioId}`, 'utf8');
}

export function identificadorUsuarioWebauthnCuenta(
  empresaId: number,
  usuarioId: number,
): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(`cuenta:${empresaId}:${usuarioId}`);
}

export function rpIdDe(host: string, dominio: string): string {
  const nombre = host.trim().toLowerCase().replace(/\.$/, '');
  if (dominio && (nombre === dominio || nombre.endsWith(`.${dominio}`))) {
    return dominio;
  }
  return nombre;
}

export function intentoMfa(
  operacion: OperacionLimitada,
  ip: string,
  empresaId: number,
  usuarioId: number,
): IntentoCuenta {
  return { operacion, ip, empresa: `empresa-${empresaId}`, correo: `cuenta-${usuarioId}` };
}
