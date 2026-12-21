import { createHmac, randomBytes } from 'node:crypto';
import {
  calcularHashToken,
  esFormatoDeToken,
  generarTokenVerificacion,
} from '../../plataforma/verificacion-correo/token-verificacion';
import { generarTokenIngreso, leerTokenIngreso } from '../mfa/reglas-mfa';

export const VARIABLE_GOOGLE_CLIENTE_ID = 'GOOGLE_CLIENTE_ID';
export const VARIABLE_GOOGLE_CLIENTE_SECRETO = 'GOOGLE_CLIENTE_SECRETO';
export const VARIABLE_GOOGLE_RETORNO = 'GOOGLE_RETORNO';
export const RUTA_RETORNO_GOOGLE_API = '/api/seguridad/google/retorno';
export const EMISOR_GOOGLE = 'https://accounts.google.com';
export const ALCANCE_GOOGLE = 'openid email';
export const SEGUNDOS_INTENTO_GOOGLE = 10 * 60;
export const FORMATO_INTENTO_GOOGLE = /^[0-9a-f]{32}$/;

const FORMATO_CLIENTE = /^[a-z0-9-]+\.apps\.googleusercontent\.com$/;
const FORMATO_SECRETO = /^\S{1,256}$/;
const PREFIJO_COOKIE_SEGURA = '__Host-almacenity_google_';
const PREFIJO_COOKIE_LOCAL = 'almacenity_google_';

export const MENSAJE_GOOGLE_NO_DISPONIBLE =
  'Google no está disponible en este momento. Usa tu correo y tu contraseña.';
export const MENSAJE_ENTRADA_GOOGLE_INVALIDA =
  'No se pudo entrar con Google. Revisa el usuario de empresa vinculado o inténtalo de nuevo.';
export const MENSAJE_VINCULO_GOOGLE_INVALIDO =
  'No se pudo vincular esa cuenta de Google. Inténtalo de nuevo o usa otra.';
export const MENSAJE_GOOGLE_SIN_VINCULO = 'Tu cuenta no tiene Google vinculado.';
export const MENSAJE_DESVINCULO_GOOGLE_INVALIDO =
  'No se pudo quitar Google. Recarga la página e inténtalo de nuevo.';
export const MENSAJE_DESVINCULO_GOOGLE_COMPLETO =
  'Quitaste Google. Cerramos tus demás sesiones por seguridad.';
export const MENSAJE_VINCULO_GOOGLE_EXISTENTE = 'Tu cuenta ya tiene Google vinculado.';
export const MENSAJE_VINCULO_GOOGLE_SESION =
  'Para administrar Google, entra con tu código de empresa y tu correo.';
export const MENSAJE_VINCULO_GOOGLE_SIN_FACTOR =
  'Para administrar Google, confirma con tu llave de acceso o tu app de autenticación.';
export const MENSAJE_VINCULO_GOOGLE_COMPLETO =
  'Vinculaste Google. Cerramos tus demás sesiones por seguridad.';

export interface CredencialesGoogle {
  clienteId: string;
  secreto: string;
  retorno: string;
}

export interface SecretosIntento {
  estado: string;
  navegador: string;
}

export interface NavegadorDelIntento {
  empresaId: number | null;
  secreto: string;
  hash: string;
  registro: boolean;
}

export function leerCredencialesGoogle(
  valores: { clienteId?: string; secreto?: string; retorno?: string },
  origenCentral: string | null,
): CredencialesGoogle | null {
  const clienteId = (valores.clienteId ?? '').trim();
  const secreto = (valores.secreto ?? '').trim();
  const retorno = (valores.retorno ?? '').trim();
  const valida =
    origenCentral !== null &&
    FORMATO_CLIENTE.test(clienteId) &&
    FORMATO_SECRETO.test(secreto) &&
    retorno === `${origenCentral}${RUTA_RETORNO_GOOGLE_API}`;
  return valida ? { clienteId, secreto, retorno } : null;
}

export function generarSecretosIntento(empresaId: number): SecretosIntento {
  return { estado: generarTokenVerificacion(), navegador: generarTokenIngreso(empresaId) };
}

export function generarSecretosRegistroGoogle(): SecretosIntento {
  return {
    estado: generarTokenVerificacion(),
    navegador: `registro.${randomBytes(32).toString('base64url')}`,
  };
}

export function hashDeEstado(estado: unknown): string | null {
  return typeof estado === 'string' && esFormatoDeToken(estado) ? calcularHashToken(estado) : null;
}

export function referenciaDeIntento(estadoHash: string): string {
  return estadoHash.slice(0, 32);
}

export function leerNavegador(valor: string | null): NavegadorDelIntento | null {
  if (valor && /^registro\.[A-Za-z0-9_-]{43}$/.test(valor)) {
    return { empresaId: null, secreto: valor, hash: calcularHashToken(valor), registro: true };
  }
  const leido = leerTokenIngreso(valor);
  return leido && valor ? { ...leido, secreto: valor, registro: false } : null;
}

function derivar(navegador: string, uso: string): string {
  return createHmac('sha256', navegador).update(`almacenity-google:${uso}`).digest('base64url');
}

export function nonceDe(navegador: string): string {
  return derivar(navegador, 'nonce');
}

export function verificadorPkceDe(navegador: string): string {
  return derivar(navegador, 'pkce');
}

export function nombreCookieGoogle(referencia: string, seguro: boolean): string {
  return `${seguro ? PREFIJO_COOKIE_SEGURA : PREFIJO_COOKIE_LOCAL}${referencia}`;
}

export function cookieDeIntento(referencia: string, seguro: boolean, navegador: string): string {
  const atributos = `Path=/; HttpOnly; SameSite=Lax; Max-Age=${navegador ? SEGUNDOS_INTENTO_GOOGLE : 0}`;
  return `${nombreCookieGoogle(referencia, seguro)}=${navegador}; ${atributos}${seguro ? '; Secure' : ''}`;
}
