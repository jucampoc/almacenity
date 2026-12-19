import { pbkdf2, randomBytes, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import {
  generarCodigosRecuperacion,
  hashDeCodigoRecuperacion,
  normalizarCodigoRecuperacion,
} from '../../plataforma/mfa/codigos-recuperacion';

const derivar = promisify(pbkdf2);
const ESQUEMA = 'pbkdf2-sha256';
const FORMATO = /^pbkdf2-sha256\$(\d{4,8})\$([A-Za-z0-9_-]{22})\$([A-Za-z0-9_-]{43})$/;

export const PARAMETROS_CODIGO_GUARDADO = {
  iteraciones: 600_000,
  longitudSal: 16,
  longitudHash: 32,
} as const;

export const MAXIMO_FALLOS_CODIGOS = 100;

export interface CodigoGuardado {
  id: number;
  hash: string;
}

export interface CodigosPreparados {
  codigos: string[];
  hashes: string[];
}

export function conSal(guardado: CodigoGuardado): boolean {
  return FORMATO.test(guardado.hash);
}

export async function hashearCodigoGuardado(codigo: string): Promise<string> {
  const normalizado = normalizarCodigoRecuperacion(codigo);
  if (!normalizado) {
    throw new Error('El código de recuperación no tiene el formato esperado.');
  }
  const { iteraciones, longitudSal, longitudHash } = PARAMETROS_CODIGO_GUARDADO;
  const sal = randomBytes(longitudSal);
  const hash = await derivar(normalizado, sal, iteraciones, longitudHash, 'sha256');
  return [ESQUEMA, iteraciones, sal.toString('base64url'), hash.toString('base64url')].join('$');
}

async function coincide(normalizado: string, guardado: string): Promise<boolean> {
  const partes = FORMATO.exec(guardado);
  if (!partes) {
    return false;
  }
  const esperado = Buffer.from(partes[3], 'base64url');
  const calculado = await derivar(
    normalizado,
    Buffer.from(partes[2], 'base64url'),
    Number(partes[1]),
    esperado.length,
    'sha256',
  );
  return timingSafeEqual(calculado, esperado);
}

export async function buscarCodigoGuardado(
  codigo: string,
  guardados: CodigoGuardado[],
): Promise<number | null> {
  const normalizado = normalizarCodigoRecuperacion(codigo);
  if (!normalizado) {
    return null;
  }
  const heredado = hashDeCodigoRecuperacion(normalizado);
  const coincidencias = await Promise.all(
    guardados.map(async function (guardado) {
      return guardado.hash === heredado || coincide(normalizado, guardado.hash);
    }),
  );
  return guardados[coincidencias.indexOf(true)]?.id ?? null;
}

export async function prepararCodigosGuardados(): Promise<CodigosPreparados> {
  const codigos = generarCodigosRecuperacion();
  return { codigos, hashes: await Promise.all(codigos.map(hashearCodigoGuardado)) };
}
