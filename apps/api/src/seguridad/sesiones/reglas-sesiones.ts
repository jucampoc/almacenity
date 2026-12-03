import { esCodigoEmpresaValido } from '../../plataforma/empresas/codigo-empresa';
import {
  calcularHashToken,
  esFormatoDeToken,
  generarTokenVerificacion,
} from '../../plataforma/verificacion-correo/token-verificacion';

export const DURACION_MAXIMA_SESION_MS = 12 * 60 * 60_000;
export const INACTIVIDAD_MAXIMA_SESION_MS = 60 * 60_000;
export const MAXIMO_SESIONES_POR_CUENTA = 5;
export const CABECERA_EMPRESA = 'x-almacenity-empresa';
export const PREFIJO_COOKIE_SEGURA = '__Host-almacenity_sesion_';
export const PREFIJO_COOKIE_LOCAL = 'almacenity_sesion_';
export const LONGITUD_MAXIMA_DESCRIPCION = 80;

export function generarIdentificadorSesionCuenta(): string {
  return generarTokenVerificacion();
}

export function esIdentificadorSesionCuenta(valor: unknown): valor is string {
  return typeof valor === 'string' && esFormatoDeToken(valor);
}

export function hashDeSesionCuenta(identificador: string): string {
  return calcularHashToken(identificador);
}

export function leerCodigoDeCabecera(valor: unknown): string | null {
  if (typeof valor !== 'string') {
    return null;
  }
  return esCodigoEmpresaValido(valor) ? valor : null;
}

export function nombreCookieSesionCuenta(codigo: string, seguro: boolean): string {
  return `${seguro ? PREFIJO_COOKIE_SEGURA : PREFIJO_COOKIE_LOCAL}${codigo}`;
}

function atributosCookie(seguro: boolean, maximoSegundos: number): string {
  const partes = ['Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${maximoSegundos}`];
  if (seguro) {
    partes.push('Secure');
  }
  return partes.join('; ');
}

export function cookieDeSesionCuenta(
  codigo: string,
  seguro: boolean,
  identificador: string,
  venceEn: Date,
  ahora: Date = new Date(),
): string {
  const segundos = Math.max(0, Math.floor((venceEn.getTime() - ahora.getTime()) / 1000));
  return `${nombreCookieSesionCuenta(codigo, seguro)}=${identificador}; ${atributosCookie(seguro, segundos)}`;
}

export function cookieDeCierreCuenta(codigo: string, seguro: boolean): string {
  return `${nombreCookieSesionCuenta(codigo, seguro)}=; ${atributosCookie(seguro, 0)}`;
}

const NAVEGADORES: [RegExp, string][] = [
  [/Edg\//, 'Edge'],
  [/OPR\/|Opera/, 'Opera'],
  [/SamsungBrowser\//, 'Samsung Internet'],
  [/Firefox\/|FxiOS\//, 'Firefox'],
  [/Chrome\/|CriOS\//, 'Chrome'],
  [/Safari\//, 'Safari'],
];

const SISTEMAS: [RegExp, string][] = [
  [/Android/, 'Android'],
  [/iPhone|iPad|iPod/, 'iOS'],
  [/Windows/, 'Windows'],
  [/Mac OS X|Macintosh/, 'macOS'],
  [/CrOS/, 'ChromeOS'],
  [/Linux/, 'Linux'],
];

function primeraCoincidencia(texto: string, opciones: [RegExp, string][]): string | null {
  for (const [patron, nombre] of opciones) {
    if (patron.test(texto)) {
      return nombre;
    }
  }
  return null;
}

export function describirAgente(agente: unknown): string | null {
  if (typeof agente !== 'string' || agente.length === 0) {
    return null;
  }
  const texto = agente.slice(0, 512);
  const navegador = primeraCoincidencia(texto, NAVEGADORES);
  const sistema = primeraCoincidencia(texto, SISTEMAS);
  if (navegador && sistema) {
    return `${navegador} en ${sistema}`;
  }
  return navegador ?? sistema;
}
