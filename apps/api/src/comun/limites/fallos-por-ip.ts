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
import { catchError, throwError, type Observable } from 'rxjs';
import { mensajeDemasiadosIntentos } from './guard-limites';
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

@Injectable()
export class GuardFallosPorIp implements CanActivate {
  constructor(private readonly registro: RegistroFallos) {}

  canActivate(contexto: ExecutionContext): boolean {
    const estado = this.registro.consultar(claveDe(contexto));
    if (!estado.bloqueado) {
      return true;
    }
    contexto
      .switchToHttp()
      .getResponse<Response>()
      .setHeader('Retry-After', String(estado.segundosRestantes));
    throw new ThrottlerException(mensajeDemasiadosIntentos(estado.segundosRestantes));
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
