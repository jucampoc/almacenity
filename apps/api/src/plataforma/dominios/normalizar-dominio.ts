import { domainToASCII } from 'node:url';
import { LONGITUD_DOMINIO_EMPRESA } from '@almacenity/tipos';

const CARACTERES_DOMINIO = /^[\p{L}\p{M}\p{N}.-]+$/u;
const DOMINIO_CANONICO = /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/;

export function normalizarDominio(texto: string): string | null {
  const limpio = texto.normalize('NFC').trim();
  if (!CARACTERES_DOMINIO.test(limpio)) {
    return null;
  }
  const dominio = domainToASCII(limpio.replace(/\.$/, '')).toLowerCase();
  return dominio.length <= LONGITUD_DOMINIO_EMPRESA && DOMINIO_CANONICO.test(dominio)
    ? dominio
    : null;
}

export function perteneceADominio(candidato: string, dominio: string): boolean {
  return candidato === dominio || candidato.endsWith(`.${dominio}`);
}
