import { createHash, createHmac } from 'node:crypto';
import type { ConfigService } from '@nestjs/config';

export const VARIABLE_CLAVE_LIMITES = 'LIMITES_CLAVE';
export const MENSAJE_CLAVE_LIMITES_INVALIDA = `${VARIABLE_CLAVE_LIMITES} debe ser una clave aleatoria de 32 bytes en base64.`;
export const MENSAJE_CLAVE_LIMITES_OBLIGATORIA = `En producción hay que definir ${VARIABLE_CLAVE_LIMITES}: protege las direcciones IP y los identificadores de los límites.`;
const BYTES_CLAVE = 32;

export function leerClaveLimites(configuracion: ConfigService): Buffer | null {
  const texto = (configuracion.get<string>(VARIABLE_CLAVE_LIMITES) ?? '').trim();
  if (texto === '') {
    if (configuracion.get<string>('NODE_ENV') === 'production') {
      throw new Error(MENSAJE_CLAVE_LIMITES_OBLIGATORIA);
    }
    return null;
  }
  const clave = Buffer.from(texto, 'base64');
  if (clave.length !== BYTES_CLAVE || clave.toString('base64') !== texto) {
    throw new Error(MENSAJE_CLAVE_LIMITES_INVALIDA);
  }
  return clave;
}

export function huellaDeClave(clave: string, secreto: Buffer | null): string {
  const huella = secreto ? createHmac('sha256', secreto) : createHash('sha256');
  return huella.update(clave, 'utf8').digest('hex');
}
