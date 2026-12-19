import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { VARIABLE_URL_PLATAFORMA } from '../conexion/conexion-plataforma.service';
import { RevisionPeriodica } from './revision-periodica';
import { SuscripcionesPlataformaRepository } from './suscripciones-plataforma.repository';

export const VARIABLE_SUSPENSION_IMPAGO = 'SUSPENSION_IMPAGO';
export const SUSPENSION_IMPAGO_DESACTIVADA = 'desactivada';
export const MENSAJE_REVISION_IMPAGO_FALLIDA =
  'No se pudo revisar las suscripciones vencidas. Se intentará en la próxima revisión.';
export const MENSAJE_AVISOS_SIN_PROGRAMAR =
  'No se pudieron programar los avisos de suscripción. Se intentará en la próxima revisión.';

@Injectable()
export class SuspensionImpagoService
  extends RevisionPeriodica
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly registro = new Logger('SuspensionImpago');

  constructor(
    private readonly repositorio: SuscripcionesPlataformaRepository,
    private readonly configuracion: ConfigService,
  ) {
    super();
  }

  onApplicationBootstrap(): void {
    if (
      this.configuracion.get<string>(VARIABLE_URL_PLATAFORMA) &&
      this.configuracion.get<string>(VARIABLE_SUSPENSION_IMPAGO) !== SUSPENSION_IMPAGO_DESACTIVADA
    ) {
      this.programar();
    }
  }

  protected async ejecutar(): Promise<number> {
    try {
      await this.repositorio.programarAvisos();
    } catch {
      this.registro.warn(MENSAJE_AVISOS_SIN_PROGRAMAR);
    }
    try {
      const suspendidas = await this.repositorio.suspenderPorImpago();
      if (suspendidas > 0) {
        this.registro.log(`Empresas suspendidas automáticamente por impago: ${suspendidas}.`);
      }
      return suspendidas;
    } catch {
      this.registro.warn(MENSAJE_REVISION_IMPAGO_FALLIDA);
      return 0;
    }
  }
}
