import { Injectable, Logger } from '@nestjs/common';

@Injectable()
export class TareasCuentasService {
  private readonly registro = new Logger('TareasCuentas');
  private readonly pendientes = new Set<Promise<void>>();

  lanzar(nombre: string, tarea: () => Promise<void>): void {
    const registro = this.registro;
    const pendientes = this.pendientes;
    const promesa: Promise<void> = Promise.resolve()
      .then(tarea)
      .catch(function (error: unknown) {
        registro.warn(
          `No se completó la tarea de cuentas «${nombre}»: ${error instanceof Error ? error.name : 'error'}.`,
        );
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
