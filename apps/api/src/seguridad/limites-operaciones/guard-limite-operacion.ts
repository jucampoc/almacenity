import {
  Inject,
  Injectable,
  Optional,
  ServiceUnavailableException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { ThrottlerException } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { AlertasService } from '../../comun/alertas/alertas.service';
import {
  CLAVE_LIMITE_OPERACION,
  type OperacionSensible,
} from '../../comun/decoradores/limite-operacion.decorator';
import { mensajeDemasiadosIntentos } from '../../comun/limites/guard-limites';
import { MENSAJE_PLATAFORMA_NO_DISPONIBLE } from '../../plataforma/autenticacion/mensajes-plataforma';
import {
  ALMACEN_LIMITES_PLATAFORMA,
  type AlmacenLimitesPlataforma,
  type ConteoSolicitudes,
} from '../../plataforma/limites/almacen-limites';
import {
  claveDeOperacion,
  leerUmbralesOperacion,
  VENTANA_OPERACION_MS,
  type UmbralesOperacion,
} from './reglas-limites-operaciones';

@Injectable()
export class GuardLimiteOperacion implements CanActivate {
  private readonly umbrales: UmbralesOperacion;

  constructor(
    private readonly reflector: Reflector,
    @Optional()
    @Inject(ALMACEN_LIMITES_PLATAFORMA)
    private readonly almacen: AlmacenLimitesPlataforma | null,
    private readonly alertas: AlertasService,
    configuracion: ConfigService,
  ) {
    this.umbrales = leerUmbralesOperacion(configuracion);
  }

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const operacion = this.reflector.getAllAndOverride<OperacionSensible | undefined>(
      CLAVE_LIMITE_OPERACION,
      [contexto.getHandler(), contexto.getClass()],
    );
    const umbral = operacion ? this.umbrales[operacion] : null;
    if (!operacion || umbral === null) {
      return true;
    }
    const http = contexto.switchToHttp();
    const conteo = await this.contar(operacion, http.getRequest<Request>().ip ?? '');
    if (conteo.total <= umbral) {
      return true;
    }
    this.alertas.emitirAgrupada('limite_operacion_alcanzado', { operacion, umbral });
    const segundos = Math.max(1, Math.ceil(conteo.restanteMs / 1000));
    http.getResponse<Response>().setHeader('Retry-After', String(segundos));
    throw new ThrottlerException(mensajeDemasiadosIntentos(segundos));
  }

  private async contar(operacion: OperacionSensible, ip: string): Promise<ConteoSolicitudes> {
    try {
      return await (this.almacen as AlmacenLimitesPlataforma).contar(
        claveDeOperacion(operacion, ip),
        VENTANA_OPERACION_MS,
      );
    } catch {
      this.alertas.emitirAgrupada('limitador_no_disponible', { operacion });
      throw new ServiceUnavailableException(MENSAJE_PLATAFORMA_NO_DISPONIBLE);
    }
  }
}
