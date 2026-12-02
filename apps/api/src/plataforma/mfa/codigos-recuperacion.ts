import { createHash, randomBytes } from 'node:crypto';
import { codificarBase32 } from './totp';

export const CANTIDAD_CODIGOS_RECUPERACION = 10;
const BYTES_CODIGO = 10;
const FORMATO_NORMALIZADO = /^[A-Z2-7]{16}$/;

export function generarCodigoRecuperacion(): string {
  const texto = codificarBase32(randomBytes(BYTES_CODIGO));
  return [0, 4, 8, 12]
    .map(function (inicio) {
      return texto.slice(inicio, inicio + 4);
    })
    .join('-');
}

export function generarCodigosRecuperacion(): string[] {
  const codigos = new Set<string>();
  while (codigos.size < CANTIDAD_CODIGOS_RECUPERACION) {
    codigos.add(generarCodigoRecuperacion());
  }
  return [...codigos];
}

export function normalizarCodigoRecuperacion(codigo: string): string | null {
  const normalizado = codigo.toUpperCase().replace(/[\s-]+/g, '');
  return FORMATO_NORMALIZADO.test(normalizado) ? normalizado : null;
}

export function hashDeCodigoRecuperacion(codigo: string): string | null {
  const normalizado = normalizarCodigoRecuperacion(codigo);
  return normalizado ? createHash('sha256').update(normalizado, 'utf8').digest('hex') : null;
}
