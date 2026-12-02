import {
  applyDecorators,
  HttpException,
  Injectable,
  SetMetadata,
  UseInterceptors,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ThrottlerException } from '@nestjs/throttler';
import type { Response } from 'express';
import { catchError, from, mergeMap, throwError, type Observable } from 'rxjs';
import { mensajeDemasiadosIntentos } from '../../comun/limites/guard-limites';
import { normalizarCorreoOperador } from '../autenticacion/contrasena-operador';
import type { SolicitudPlataforma } from '../autenticacion/solicitud-plataforma';
import {
  LimitesPlataformaService,
  type ClavesIntento,
  type TipoIdentificador,
} from './limites-plataforma.service';

const CLAVE_LIMITE_PLATAFORMA = 'limiteFallosPlataforma';

interface ReglaLimite {
  tipo: TipoIdentificador;
  estadoFallido: number;
}

export function LimitarFallosPlataforma(tipo: TipoIdentificador) {
  const regla: ReglaLimite = { tipo, estadoFallido: tipo === 'correo' ? 401 : 400 };
  return applyDecorators(
    SetMetadata(CLAVE_LIMITE_PLATAFORMA, regla),
    UseInterceptors(InterceptorFallosPlataforma),
  );
}

function identificadorDe(solicitud: SolicitudPlataforma, tipo: TipoIdentificador): string {
  if (tipo === 'operador') {
    return String(solicitud.sesionPlataforma?.operadorId ?? '');
  }
  const cuerpo = solicitud.body as { correo?: unknown } | undefined;
  return typeof cuerpo?.correo === 'string' ? normalizarCorreoOperador(cuerpo.correo) : '';
}

@Injectable()
export class InterceptorFallosPlataforma implements NestInterceptor {
  constructor(
    private readonly limites: LimitesPlataformaService,
    private readonly reflector: Reflector,
  ) {}

  intercept(contexto: ExecutionContext, siguiente: CallHandler): Observable<unknown> {
    const regla = this.reflector.get<ReglaLimite>(CLAVE_LIMITE_PLATAFORMA, contexto.getHandler());
    const http = contexto.switchToHttp();
    const solicitud = http.getRequest<SolicitudPlataforma>();
    const respuesta = http.getResponse<Response>();
    const limites = this.limites;
    const claves: ClavesIntento = limites.claves(
      regla.tipo,
      identificadorDe(solicitud, regla.tipo),
      solicitud.ip ?? '',
    );
    return from(limites.segundosDeEspera(claves)).pipe(
      mergeMap(function (segundos) {
        if (segundos > 0) {
          respuesta.setHeader('Retry-After', String(segundos));
          return throwError(function () {
            return new ThrottlerException(mensajeDemasiadosIntentos(segundos));
          });
        }
        return siguiente.handle().pipe(
          mergeMap(function (valor: unknown) {
            return from(limites.registrarExito(claves)).pipe(
              mergeMap(function () {
                return [valor];
              }),
            );
          }),
          catchError(function (error: unknown) {
            const fallido =
              error instanceof HttpException && error.getStatus() === regla.estadoFallido;
            const registro = fallido ? limites.registrarFallo(claves) : Promise.resolve();
            return from(registro).pipe(
              mergeMap(function () {
                return throwError(function () {
                  return error;
                });
              }),
            );
          }),
        );
      }),
    );
  }
}
