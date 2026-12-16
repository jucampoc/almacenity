import { createHash, createHmac } from 'node:crypto';
import type { ConfigService } from '@nestjs/config';

export const VARIABLE_CLAVE_LIMITES = 'LIMITES_CLAVE';
export const VARIABLE_CLAVES_ANTERIORES = 'LIMITES_CLAVES_ANTERIORES';
export const MAXIMO_CLAVES_ANTERIORES = 3;
export const MENSAJE_CLAVE_LIMITES_INVALIDA = `${VARIABLE_CLAVE_LIMITES} debe ser una clave aleatoria de 32 bytes en base64.`;
export const MENSAJE_CLAVE_LIMITES_OBLIGATORIA = `En producción hay que definir ${VARIABLE_CLAVE_LIMITES}: protege las direcciones IP y los identificadores de los límites.`;
export const MENSAJE_CLAVES_ANTERIORES_INVALIDAS = `${VARIABLE_CLAVES_ANTERIORES} admite hasta ${MAXIMO_CLAVES_ANTERIORES} claves de 32 bytes en base64, separadas por comas, distintas entre sí y de ${VARIABLE_CLAVE_LIMITES}, que debe estar definida.`;
const BYTES_CLAVE = 32;

export interface ClaveLimites {
  readonly id: string;
  readonly secreto: Buffer;
}

export interface ClavesLimites {
  readonly activa: ClaveLimites | null;
  readonly anteriores: readonly ClaveLimites[];
}

export const SIN_CLAVES: ClavesLimites = { activa: null, anteriores: [] };

function aClave(texto: string, mensaje: string): ClaveLimites {
  const secreto = Buffer.from(texto, 'base64');
  if (secreto.length !== BYTES_CLAVE || secreto.toString('base64') !== texto) {
    throw new Error(mensaje);
  }
  const id = createHmac('sha256', secreto).update('identificador-de-clave-de-limites', 'utf8');
  return { secreto, id: id.digest('hex').slice(0, 16) };
}

export function leerClavesLimites(configuracion: ConfigService): ClavesLimites {
  const textoActiva = (configuracion.get<string>(VARIABLE_CLAVE_LIMITES) ?? '').trim();
  const textoAnteriores = (configuracion.get<string>(VARIABLE_CLAVES_ANTERIORES) ?? '').trim();
  if (textoActiva === '') {
    if (configuracion.get<string>('NODE_ENV') === 'production') {
      throw new Error(MENSAJE_CLAVE_LIMITES_OBLIGATORIA);
    }
    if (textoAnteriores !== '') {
      throw new Error(MENSAJE_CLAVES_ANTERIORES_INVALIDAS);
    }
    return SIN_CLAVES;
  }
  const activa = aClave(textoActiva, MENSAJE_CLAVE_LIMITES_INVALIDA);
  const anteriores =
    textoAnteriores === ''
      ? []
      : textoAnteriores.split(',').map(function (texto) {
          return aClave(texto.trim(), MENSAJE_CLAVES_ANTERIORES_INVALIDAS);
        });
  const ids = [activa, ...anteriores].map(function (clave) {
    return clave.id;
  });
  if (anteriores.length > MAXIMO_CLAVES_ANTERIORES || new Set(ids).size !== ids.length) {
    throw new Error(MENSAJE_CLAVES_ANTERIORES_INVALIDAS);
  }
  return { activa, anteriores };
}

export function huellaDeClave(clave: string, secreto: Buffer | null): string {
  const huella = secreto ? createHmac('sha256', secreto) : createHash('sha256');
  return huella.update(clave, 'utf8').digest('hex');
}
