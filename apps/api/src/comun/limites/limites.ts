import { SetMetadata, type ExecutionContext } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { ThrottlerModuleOptions } from '@nestjs/throttler';

export const LIMITE_GENERAL = 'general';
export const LIMITE_POR_IDENTIDAD = 'intentosPorIdentidad';
export const LIMITE_POR_IP = 'intentosPorIp';

export const UN_MINUTO_MS = 60_000;
export const QUINCE_MINUTOS_MS = 15 * UN_MINUTO_MS;

export const LIMITES_POR_DEFECTO = {
  peticionesPorMinuto: 300,
  intentosPorIdentidadPorMinuto: 5,
  intentosPorIpCadaQuinceMinutos: 20,
};

const CLAVE_LIMITAR_INTENTOS = 'limitarIntentos';
const reflector = new Reflector();

export function LimitarIntentos() {
  return SetMetadata(CLAVE_LIMITAR_INTENTOS, true);
}

function limitaIntentos(contexto: ExecutionContext): boolean {
  return (
    reflector.getAllAndOverride<boolean>(CLAVE_LIMITAR_INTENTOS, [
      contexto.getHandler(),
      contexto.getClass(),
    ]) === true
  );
}

function sinLimiteDeIntentos(contexto: ExecutionContext): boolean {
  return !limitaIntentos(contexto);
}

export function normalizarTelefono(valor: unknown): string {
  return typeof valor === 'string' ? valor.replace(/\s+/g, '') : '';
}

interface SolicitudConIp {
  ip?: string;
  body?: { telefono?: unknown };
}

export function trackerPorIpYTelefono(solicitud: SolicitudConIp): string {
  return `${solicitud.ip ?? ''}|${normalizarTelefono(solicitud.body?.telefono)}`;
}

function claveGeneral(_contexto: ExecutionContext, tracker: string, nombre: string): string {
  return `${nombre}|${tracker}`;
}

function leerLimite(configuracion: ConfigService, variable: string, defecto: number): number {
  const valor = configuracion.get<string>(variable);
  return valor === undefined || valor === '' ? defecto : Number(valor);
}

export function crearOpcionesLimites(configuracion: ConfigService): ThrottlerModuleOptions {
  return {
    setHeaders: false,
    throttlers: [
      {
        name: LIMITE_GENERAL,
        ttl: UN_MINUTO_MS,
        limit: leerLimite(
          configuracion,
          'LIMITE_PETICIONES_POR_MINUTO',
          LIMITES_POR_DEFECTO.peticionesPorMinuto,
        ),
        generateKey: claveGeneral,
      },
      {
        name: LIMITE_POR_IDENTIDAD,
        ttl: UN_MINUTO_MS,
        limit: leerLimite(
          configuracion,
          'LIMITE_INTENTOS_POR_TELEFONO',
          LIMITES_POR_DEFECTO.intentosPorIdentidadPorMinuto,
        ),
        skipIf: sinLimiteDeIntentos,
        getTracker: trackerPorIpYTelefono,
      },
      {
        name: LIMITE_POR_IP,
        ttl: QUINCE_MINUTOS_MS,
        limit: leerLimite(
          configuracion,
          'LIMITE_INTENTOS_POR_IP',
          LIMITES_POR_DEFECTO.intentosPorIpCadaQuinceMinutos,
        ),
        skipIf: sinLimiteDeIntentos,
      },
    ],
  };
}
