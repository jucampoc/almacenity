import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { VARIABLE_URL_PLATAFORMA } from '../conexion/conexion-plataforma.service';
import { RevisionPeriodica } from './revision-periodica';
import { SuscripcionesPlataformaRepository } from './suscripciones-plataforma.repository';

export const MENSAJE_CIERRE_TERMINACIONES_FALLIDO =
  'No se pudieron cerrar las suscripciones terminadas. Se intentará en la próxima revisión.';

@Injectable()
export class CierreTerminacionesService
  extends RevisionPeriodica
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly registro = new Logger('CierreTerminaciones');

  constructor(
    private readonly repositorio: SuscripcionesPlataformaRepository,
    private readonly configuracion: ConfigService,
  ) {
    super();
  }

  onApplicationBootstrap(): void {
    if (this.configuracion.get<string>(VARIABLE_URL_PLATAFORMA)) {
      this.programar();
    }
  }

  protected async ejecutar(): Promise<number> {
    try {
      const cerradas = await this.repositorio.cerrarTerminaciones();
      if (cerradas > 0) {
        this.registro.log(`Suscripciones cerradas al final de su periodo pagado: ${cerradas}.`);
      }
      return cerradas;
    } catch {
      this.registro.warn(MENSAJE_CIERRE_TERMINACIONES_FALLIDO);
      return 0;
    }
  }
}
