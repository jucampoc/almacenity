import { createHmac, timingSafeEqual } from 'node:crypto';
import { RUTA_PUBLICA_ARCHIVOS } from './almacenamiento-local';

export const FIRMA_ARCHIVOS = Symbol('FIRMA_ARCHIVOS');
export const RUTA_ARCHIVOS_PRIVADOS = `${RUTA_PUBLICA_ARCHIVOS}/privados`;
export const VIGENCIA_FIRMA_SEGUNDOS = 60 * 60;
export const TRAMO_FIRMA_SEGUNDOS = 15 * 60;
const CONTEXTO_LLAVE = 'almacenity:archivos-privados:v1';
const PATRON_EXPIRA = /^[1-9][0-9]{0,11}$/;
const PATRON_FIRMA = /^[A-Za-z0-9_-]{43}$/;

export function derivarLlaveFirma(secreto: string): Buffer {
  return createHmac('sha256', secreto).update(CONTEXTO_LLAVE).digest();
}

export class FirmaArchivos {
  constructor(
    private readonly llave: Buffer,
    private readonly ahora: () => number = Date.now,
  ) {}

  urlFirmada(clave: string): string {
    const segundos = Math.floor(this.ahora() / 1000);
    const expira =
      (Math.floor(segundos / TRAMO_FIRMA_SEGUNDOS) + 1) * TRAMO_FIRMA_SEGUNDOS +
      VIGENCIA_FIRMA_SEGUNDOS;
    return `${RUTA_ARCHIVOS_PRIVADOS}/${clave}?expira=${expira}&firma=${this.firma(clave, expira)}`;
  }

  segundosRestantes(clave: string, expira: unknown, firma: unknown): number | null {
    if (
      typeof expira !== 'string' ||
      typeof firma !== 'string' ||
      !PATRON_EXPIRA.test(expira) ||
      !PATRON_FIRMA.test(firma)
    ) {
      return null;
    }
    const vence = Number(expira);
    const restantes = vence - Math.floor(this.ahora() / 1000);
    if (restantes <= 0 || restantes > VIGENCIA_FIRMA_SEGUNDOS + TRAMO_FIRMA_SEGUNDOS) {
      return null;
    }
    const esperada = Buffer.from(this.firma(clave, vence));
    const recibida = Buffer.from(firma);
    return timingSafeEqual(esperada, recibida) ? restantes : null;
  }

  private firma(clave: string, expira: number): string {
    return createHmac('sha256', this.llave).update(`${clave}\n${expira}`).digest('base64url');
  }
}
