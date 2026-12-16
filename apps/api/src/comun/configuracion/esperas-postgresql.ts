import type { ConfigService } from '@nestjs/config';
import type { PoolConfig } from 'pg';
import { clienteConCorte } from './cliente-con-corte';

export const VARIABLE_ESPERA_CONEXION = 'POSTGRES_ESPERA_CONEXION_MS';
export const VARIABLE_ESPERA_LIMITES = 'LIMITES_ESPERA_OPERACION_MS';
export const VARIABLE_ESPERA_CONSULTA = 'POSTGRES_ESPERA_CONSULTA_MS';
export const VARIABLE_ESPERA_RED = 'POSTGRES_ESPERA_RED_MS';
export const ESPERA_CONEXION_DESARROLLO_MS = 5_000;
export const ESPERA_CONSULTA_DESARROLLO_MS = 15_000;
export const ESPERA_RED_DESARROLLO_MS = 30_000;
export const ESPERA_TRANSACCION_MS = 5_000;
export const OPCIONES_TRANSACCION_LARGA = { maxWait: 10_000, timeout: 15_000 } as const;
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

export function leerEsperaConsulta(configuracion: ConfigService): number {
  return leerEspera(configuracion, VARIABLE_ESPERA_CONSULTA, ESPERA_CONSULTA_DESARROLLO_MS);
}

export function leerEsperaLimites(configuracion: ConfigService): number {
  return leerEspera(configuracion, VARIABLE_ESPERA_LIMITES, ESPERA_LIMITES_DESARROLLO_MS);
}

export function leerEsperaRed(configuracion: ConfigService): number {
  const espera = leerEspera(configuracion, VARIABLE_ESPERA_RED, ESPERA_RED_DESARROLLO_MS);
  const minima = Math.max(leerEsperaConsulta(configuracion), OPCIONES_TRANSACCION_LARGA.timeout);
  if (espera <= minima) {
    throw new Error(
      `${VARIABLE_ESPERA_RED} debe ser mayor que ${minima} milisegundos: más que la consulta y la transacción más largas.`,
    );
  }
  return espera;
}

export function esperasDePool(configuracion: ConfigService): PoolConfig {
  return {
    Client: clienteConCorte(leerEsperaRed(configuracion)),
    connectionTimeoutMillis: leerEspera(
      configuracion,
      VARIABLE_ESPERA_CONEXION,
      ESPERA_CONEXION_DESARROLLO_MS,
    ),
    keepAlive: true,
    keepAliveInitialDelayMillis: RETRASO_KEEPALIVE_MS,
  };
}

export function esperasDePlataforma(configuracion: ConfigService): PoolConfig {
  return {
    ...esperasDePool(configuracion),
    statement_timeout: leerEsperaConsulta(configuracion),
  };
}

export function esperasDeLimites(configuracion: ConfigService): PoolConfig {
  const espera = leerEsperaLimites(configuracion);
  return {
    ...esperasDePool(configuracion),
    connectionTimeoutMillis: espera,
    statement_timeout: espera,
    query_timeout: espera,
  };
}
