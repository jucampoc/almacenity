import {
  applyDecorators,
  SetMetadata,
  UseGuards,
  UseInterceptors,
  type ExecutionContext,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { ThrottlerModuleOptions, ThrottlerStorage } from '@nestjs/throttler';
import {
  GuardAltasPorIp,
  GuardFallosPorIp,
  InterceptorAltas,
  InterceptorFallos,
} from './fallos-por-ip';
import {
  GuardPedidosEmpleado,
  GuardPedidosPorCliente,
  InterceptorPedidos,
  InterceptorPedidosEmpleado,
} from './pedidos-por-cliente';

export const LIMITE_GENERAL = 'general';
export const LIMITE_POR_IDENTIDAD = 'intentosPorIdentidad';
export const LIMITE_PUBLICO = 'publico';

export const UN_MINUTO_MS = 60_000;

export const LIMITES_POR_DEFECTO = {
  peticionesPorMinuto: 1000,
  intentosPorIdentidadPorMinuto: 5,
  publicoPorMinuto: 120,
};

const CLAVE_LIMITAR_INTENTOS = 'limitarIntentos';
const CLAVE_LIMITE_PUBLICO = 'limitePublico';
const reflector = new Reflector();

export function LimitarIntentos() {
  return applyDecorators(
    SetMetadata(CLAVE_LIMITAR_INTENTOS, true),
    UseGuards(GuardFallosPorIp),
    UseInterceptors(InterceptorFallos),
  );
}

export function LimitarAltas() {
  return applyDecorators(UseGuards(GuardAltasPorIp), UseInterceptors(InterceptorAltas));
}

export function LimitarPedidos() {
  return applyDecorators(UseGuards(GuardPedidosPorCliente), UseInterceptors(InterceptorPedidos));
}

export function LimitarPedidosEmpleado() {
  return applyDecorators(
    UseGuards(GuardPedidosEmpleado),
    UseInterceptors(InterceptorPedidosEmpleado),
  );
}

export function LimitePublico() {
  return SetMetadata(CLAVE_LIMITE_PUBLICO, true);
}

function tieneMarca(contexto: ExecutionContext, clave: string): boolean {
  return (
    reflector.getAllAndOverride<boolean>(clave, [contexto.getHandler(), contexto.getClass()]) ===
    true
  );
}

function sinLimiteDeIntentos(contexto: ExecutionContext): boolean {
  return !tieneMarca(contexto, CLAVE_LIMITAR_INTENTOS);
}

function sinLimitePublico(contexto: ExecutionContext): boolean {
  return !tieneMarca(contexto, CLAVE_LIMITE_PUBLICO);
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
  const valor = (configuracion.get<string>(variable) ?? '').trim();
  if (valor === '') {
    return defecto;
  }
  if (!/^[1-9]\d{0,8}$/.test(valor)) {
    throw new Error(`${variable} debe ser un entero mayor o igual que 1.`);
  }
  return Number(valor);
}

export function crearOpcionesLimites(
  configuracion: ConfigService,
  almacen?: ThrottlerStorage,
): ThrottlerModuleOptions {
  return {
    storage: almacen,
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
        name: LIMITE_PUBLICO,
        ttl: UN_MINUTO_MS,
        limit: leerLimite(
          configuracion,
          'LIMITE_PUBLICO_POR_MINUTO',
          LIMITES_POR_DEFECTO.publicoPorMinuto,
        ),
        skipIf: sinLimitePublico,
        generateKey: claveGeneral,
      },
    ],
  };
}
