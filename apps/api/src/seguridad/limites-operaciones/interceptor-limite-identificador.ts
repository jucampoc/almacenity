import {
  Injectable,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Response } from 'express';
import type { Observable } from 'rxjs';
import {
  CLAVE_IDENTIFICADOR_LIMITE,
  CLAVE_LIMITE_OPERACION,
  type OperacionSensible,
  type TipoIdentificadorLimite,
} from '../../comun/decoradores/limite-operacion.decorator';
import { identificadorDe, type SolicitudConIdentificador } from './identificadores';
import { LimitesOperacionesService } from './limites-operaciones.service';

@Injectable()
export class InterceptorLimiteIdentificador implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly limites: LimitesOperacionesService,
  ) {}

  async intercept(
    contexto: ExecutionContext,
    siguiente: CallHandler,
  ): Promise<Observable<unknown>> {
    const objetivos = [contexto.getHandler(), contexto.getClass()];
    const operacion = this.reflector.getAllAndOverride<OperacionSensible | undefined>(
      CLAVE_LIMITE_OPERACION,
      objetivos,
    );
    const tipo = this.reflector.getAllAndOverride<TipoIdentificadorLimite | undefined>(
      CLAVE_IDENTIFICADOR_LIMITE,
      objetivos,
    );
    if (operacion && tipo) {
      const http = contexto.switchToHttp();
      const identificador = identificadorDe(tipo, http.getRequest<SolicitudConIdentificador>());
      if (identificador) {
        await this.limites.exigir(
          operacion,
          'identificador',
          identificador,
          http.getResponse<Response>(),
        );
      }
    }
    return siguiente.handle();
  }
}
