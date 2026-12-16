import type { ConfigService } from '@nestjs/config';
import type { PoolConfig } from 'pg';

export const VARIABLE_ESPERA_CONEXION = 'POSTGRES_ESPERA_CONEXION_MS';
export const VARIABLE_ESPERA_LIMITES = 'LIMITES_ESPERA_OPERACION_MS';
export const ESPERA_CONEXION_DESARROLLO_MS = 5_000;
export const ESPERA_LIMITES_DESARROLLO_MS = 2_000;
export const ESPERA_MINIMA_MS = 100;
export const ESPERA_MAXIMA_MS = 60_000;
const RETRASO_KEEPALIVE_MS = 10_000;

function leerEspera(configuracion: ConfigService, variable: string, desarrolloMs: number): number {
  const texto = (configuracion.get<string>(variable) ?? '').trim();
  if (texto === '') {
    if (configuracion.get<string>('NODE_ENV') === 'production') {
      throw new Error(`En producción hay que definir ${variable}.`);
    }
    return desarrolloMs;
  }
  const espera = /^\d{1,5}$/.test(texto) ? Number(texto) : 0;
  if (espera < ESPERA_MINIMA_MS || espera > ESPERA_MAXIMA_MS) {
    throw new Error(
      `${variable} debe ser un entero entre ${ESPERA_MINIMA_MS} y ${ESPERA_MAXIMA_MS} milisegundos.`,
    );
  }
  return espera;
}

export function esperasDePool(configuracion: ConfigService): PoolConfig {
  return {
    connectionTimeoutMillis: leerEspera(
      configuracion,
      VARIABLE_ESPERA_CONEXION,
      ESPERA_CONEXION_DESARROLLO_MS,
    ),
    keepAlive: true,
    keepAliveInitialDelayMillis: RETRASO_KEEPALIVE_MS,
  };
}

export function esperasDeLimites(configuracion: ConfigService): PoolConfig {
  const espera = leerEspera(configuracion, VARIABLE_ESPERA_LIMITES, ESPERA_LIMITES_DESARROLLO_MS);
  return {
    ...esperasDePool(configuracion),
    connectionTimeoutMillis: espera,
    statement_timeout: espera,
    query_timeout: espera,
  };
}
