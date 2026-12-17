import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { AlertasService } from '../../comun/alertas/alertas.service';

@Injectable()
export class TareasCuentasService {
  private readonly registro = new Logger('TareasCuentas');
  private readonly pendientes = new Set<Promise<void>>();

  constructor(private readonly alertas: AlertasService) {}

  lanzar(nombre: string, tarea: () => Promise<void>): void {
    const registro = this.registro;
    const pendientes = this.pendientes;
    const alertas = this.alertas;
    const promesa: Promise<void> = Promise.resolve()
      .then(tarea)
      .catch(function (error: unknown) {
        registro.warn(
          `No se completó la tarea de cuentas «${nombre}»: ${error instanceof Error ? error.name : 'error'}.`,
        );
        alertas.emitirAgrupada('tarea_cuentas_fallida', {
          tarea: nombre,
          causa: error instanceof ServiceUnavailableException ? 'servicio_no_disponible' : 'otra',
        });
      })
      .finally(function () {
        pendientes.delete(promesa);
      });
    pendientes.add(promesa);
  }

  async esperar(): Promise<void> {
    while (this.pendientes.size > 0) {
      await Promise.all([...this.pendientes]);
    }
  }
}
