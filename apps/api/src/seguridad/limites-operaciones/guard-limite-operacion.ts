import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import {
  CLAVE_LIMITE_OPERACION,
  type OperacionSensible,
} from '../../comun/decoradores/limite-operacion.decorator';
import { LimitesOperacionesService } from './limites-operaciones.service';

@Injectable()
export class GuardLimiteOperacion implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly limites: LimitesOperacionesService,
  ) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const operacion = this.reflector.getAllAndOverride<OperacionSensible | undefined>(
      CLAVE_LIMITE_OPERACION,
      [contexto.getHandler(), contexto.getClass()],
    );
    if (operacion) {
      const http = contexto.switchToHttp();
      await this.limites.exigir(
        operacion,
        'ip',
        http.getRequest<Request>().ip ?? '',
        http.getResponse<Response>(),
      );
    }
    return true;
  }
}
