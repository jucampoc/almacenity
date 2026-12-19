import {
  Catch,
  HttpException,
  Logger,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { STATUS_CODES } from 'node:http';
import { limitePlanDeError } from '../prisma/limite-plan';
import { ServicioEnPausaException } from './servicio-en-pausa.exception';

export const MENSAJE_ERROR_INESPERADO = 'Ocurrió un error inesperado. Intenta de nuevo.';
export const MENSAJE_RECURSO_INEXISTENTE = 'El recurso solicitado no existe';
export const MENSAJE_JSON_INVALIDO = 'El cuerpo de la petición no es un JSON válido';
export const MENSAJE_PETICION_GRANDE = 'La petición es demasiado grande';

const MENSAJES_POR_ESTADO: Record<number, string> = {
  400: 'La petición no es válida',
  401: 'La sesión no es válida o expiró',
  403: 'No tienes permiso para realizar esta acción',
  404: MENSAJE_RECURSO_INEXISTENTE,
  405: 'El método no está permitido para este recurso',
  406: 'El formato solicitado no está disponible',
  408: 'La petición tardó demasiado',
  409: 'La petición entra en conflicto con el estado actual',
  413: MENSAJE_PETICION_GRANDE,
  415: 'El tipo de contenido no es compatible',
  422: 'La petición no se pudo procesar',
  429: 'Demasiados intentos. Intenta de nuevo más tarde.',
};

const MENSAJE_4XX = 'La petición no es válida';
const ESTADO_PETICION_INVALIDA = 400;
const ESTADO_ERROR_INTERNO = 500;

const PATRONES_DEL_FRAMEWORK = [
  /^Cannot [A-Z]+ /,
  /^Forbidden resource$/,
  /^Validation failed/,
  /^URI malformed$/,
  /^ThrottlerException/,
  /^request entity too large$/i,
];

export interface CuerpoError {
  statusCode: number;
  message: string | string[];
  error?: string;
  [clave: string]: unknown;
}

export interface ExcepcionResuelta {
  estado: number;
  cuerpo: CuerpoError | object;
  inesperada: boolean;
}

interface ErrorConEstado {
  status?: unknown;
  statusCode?: unknown;
  type?: unknown;
}

export function mensajeGenerico(estado: number): string {
  if (estado >= 500) {
    return MENSAJE_ERROR_INESPERADO;
  }
  return MENSAJES_POR_ESTADO[estado] ?? MENSAJE_4XX;
}

function frase(estado: number): string {
  return STATUS_CODES[estado] ?? 'Error';
}

function cuerpoGenerico(estado: number, mensaje = mensajeGenerico(estado)): CuerpoError {
  return { statusCode: estado, message: mensaje, error: frase(estado) };
}

export function esMensajeDelFramework(mensaje: unknown, estado: number): boolean {
  if (typeof mensaje !== 'string') {
    return false;
  }
  if (mensaje.toLowerCase() === frase(estado).toLowerCase()) {
    return true;
  }
  if (estado === ESTADO_PETICION_INVALIDA && /JSON/.test(mensaje)) {
    return true;
  }
  return PATRONES_DEL_FRAMEWORK.some(function (patron) {
    return patron.test(mensaje);
  });
}

function traducir(mensaje: string, estado: number): string {
  if (estado === ESTADO_PETICION_INVALIDA && /JSON/.test(mensaje)) {
    return MENSAJE_JSON_INVALIDO;
  }
  return mensajeGenerico(estado);
}

function resolverHttp(excepcion: HttpException): ExcepcionResuelta {
  const estado = excepcion.getStatus();
  const respuesta = excepcion.getResponse();
  if (typeof respuesta === 'string') {
    const mensaje = esMensajeDelFramework(respuesta, estado)
      ? traducir(respuesta, estado)
      : respuesta;
    return { estado, cuerpo: cuerpoGenerico(estado, mensaje), inesperada: false };
  }
  const mensaje = (respuesta as { message?: unknown }).message;
  if (esMensajeDelFramework(mensaje, estado)) {
    return {
      estado,
      cuerpo: { ...respuesta, message: traducir(mensaje as string, estado) },
      inesperada: false,
    };
  }
  return { estado, cuerpo: respuesta, inesperada: false };
}

function estadoDeError(excepcion: unknown): number | null {
  if (excepcion === null || typeof excepcion !== 'object') {
    return null;
  }
  const { status, statusCode } = excepcion as ErrorConEstado;
  const estado = typeof status === 'number' ? status : statusCode;
  return typeof estado === 'number' && estado >= 400 && estado < 500 ? estado : null;
}

export function resolverExcepcion(excepcion: unknown): ExcepcionResuelta {
  if (excepcion instanceof HttpException) {
    return resolverHttp(excepcion);
  }
  const limite = limitePlanDeError(excepcion);
  if (limite) {
    return resolverHttp(limite);
  }
  const estado = estadoDeError(excepcion);
  if (estado !== null) {
    const tipo = (excepcion as ErrorConEstado).type;
    const mensaje =
      tipo === 'entity.parse.failed' ? MENSAJE_JSON_INVALIDO : mensajeGenerico(estado);
    return { estado, cuerpo: cuerpoGenerico(estado, mensaje), inesperada: false };
  }
  return {
    estado: ESTADO_ERROR_INTERNO,
    cuerpo: cuerpoGenerico(ESTADO_ERROR_INTERNO),
    inesperada: true,
  };
}

@Catch()
export class FiltroExcepciones implements ExceptionFilter {
  private readonly registro = new Logger(FiltroExcepciones.name);

  constructor(private readonly anfitrionHttp: HttpAdapterHost) {}

  catch(excepcion: unknown, anfitrion: ArgumentsHost): void {
    const { httpAdapter } = this.anfitrionHttp;
    const http = anfitrion.switchToHttp();
    const solicitud: unknown = http.getRequest();
    const respuesta: unknown = http.getResponse();
    const resuelta = resolverExcepcion(excepcion);
    if (resuelta.inesperada) {
      const metodo = String(httpAdapter.getRequestMethod(solicitud));
      const ruta = String(httpAdapter.getRequestUrl(solicitud)).split('?')[0];
      this.registro.error(
        `Error no controlado en ${metodo} ${ruta}`,
        excepcion instanceof Error ? excepcion.stack : String(excepcion),
      );
    }
    if (excepcion instanceof ServicioEnPausaException) {
      httpAdapter.setHeader(respuesta, 'Retry-After', String(excepcion.reintentarEnSegundos));
    }
    httpAdapter.reply(respuesta, resuelta.cuerpo, resuelta.estado);
  }
}
