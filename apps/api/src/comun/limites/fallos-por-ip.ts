import {
  HttpException,
  Injectable,
  type CallHandler,
  type CanActivate,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import type { Response } from 'express';
import { catchError, tap, throwError, type Observable } from 'rxjs';
import type { ContadorVentana } from './contador-ventana';
import { mensajeDemasiadosIntentos } from './guard-limites';
import { RegistroAltas } from './registro-altas';
import { RegistroFallos } from './registro-fallos';

interface SolicitudConIp {
  ip?: string;
}

function claveDe(contexto: ExecutionContext): string {
  return contexto.switchToHttp().getRequest<SolicitudConIp>().ip ?? '';
}

const ESTADO_NO_AUTORIZADO = 401;

function esNoAutorizado(error: unknown): boolean {
  return error instanceof HttpException && error.getStatus() === ESTADO_NO_AUTORIZADO;
}

export function verificarContador(
  contador: ContadorVentana,
  contexto: ExecutionContext,
  clave = claveDe(contexto),
): boolean {
  const estado = contador.consultar(clave);
  if (!estado.bloqueado) {
    return true;
  }
  contexto
    .switchToHttp()
    .getResponse<Response>()
    .setHeader('Retry-After', String(estado.segundosRestantes));
  throw new ThrottlerException(mensajeDemasiadosIntentos(estado.segundosRestantes));
}

@Injectable()
export class GuardFallosPorIp implements CanActivate {
  constructor(private readonly registro: RegistroFallos) {}

  canActivate(contexto: ExecutionContext): boolean {
    return verificarContador(this.registro, contexto);
  }
}

@Injectable()
export class InterceptorFallos implements NestInterceptor {
  constructor(private readonly registro: RegistroFallos) {}

  intercept(contexto: ExecutionContext, siguiente: CallHandler): Observable<unknown> {
    const registro = this.registro;
    return siguiente.handle().pipe(
      catchError(function (error: unknown) {
        if (esNoAutorizado(error)) {
          registro.registrar(claveDe(contexto));
        }
        return throwError(function () {
          return error;
        });
      }),
    );
  }
}

@Injectable()
export class GuardAltasPorIp implements CanActivate {
  constructor(private readonly registro: RegistroAltas) {}

  canActivate(contexto: ExecutionContext): boolean {
    return verificarContador(this.registro, contexto);
  }
}

@Injectable()
export class InterceptorAltas implements NestInterceptor {
  constructor(private readonly registro: RegistroAltas) {}

  intercept(contexto: ExecutionContext, siguiente: CallHandler): Observable<unknown> {
    const registro = this.registro;
    return siguiente.handle().pipe(
      tap(function () {
        registro.registrar(claveDe(contexto));
      }),
    );
  }
}
