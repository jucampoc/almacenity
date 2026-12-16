import { Inject, Injectable, Optional, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ThrottlerException } from '@nestjs/throttler';
import type { Response } from 'express';
import { AlertasService } from '../../comun/alertas/alertas.service';
import type { OperacionSensible } from '../../comun/decoradores/limite-operacion.decorator';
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
  type DimensionLimite,
  type UmbralesOperacion,
} from './reglas-limites-operaciones';

@Injectable()
export class LimitesOperacionesService {
  private readonly umbrales: UmbralesOperacion;

  constructor(
    @Optional()
    @Inject(ALMACEN_LIMITES_PLATAFORMA)
    private readonly almacen: AlmacenLimitesPlataforma | null,
    private readonly alertas: AlertasService,
    configuracion: ConfigService,
  ) {
    this.umbrales = leerUmbralesOperacion(configuracion);
  }

  async exigir(
    operacion: OperacionSensible,
    dimension: DimensionLimite,
    valor: string,
    respuesta: Response,
  ): Promise<void> {
    const umbral = this.umbrales[dimension][operacion] ?? null;
    if (umbral === null) {
      return;
    }
    const conteo = await this.contar(operacion, dimension, valor);
    if (conteo.total <= umbral) {
      return;
    }
    this.alertas.emitirAgrupada('limite_operacion_alcanzado', { operacion, dimension, umbral });
    const segundos = Math.max(1, Math.ceil(conteo.restanteMs / 1000));
    respuesta.setHeader('Retry-After', String(segundos));
    throw new ThrottlerException(mensajeDemasiadosIntentos(segundos));
  }

  private async contar(
    operacion: OperacionSensible,
    dimension: DimensionLimite,
    valor: string,
  ): Promise<ConteoSolicitudes> {
    try {
      return await (this.almacen as AlmacenLimitesPlataforma).contar(
        claveDeOperacion(operacion, valor, dimension),
        VENTANA_OPERACION_MS,
      );
    } catch {
      this.alertas.emitirAgrupada('limitador_no_disponible', { operacion });
      throw new ServiceUnavailableException(MENSAJE_PLATAFORMA_NO_DISPONIBLE);
    }
  }
}
