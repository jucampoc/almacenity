import type { TareasCuentasService } from '../cuentas/tareas-cuentas';
import type { EnvioEnlacesService } from '../enlaces/envio-enlaces.service';
import type { AvisoCuenta } from '../enlaces/mensajes-enlaces';

export function avisarDirecciones(
  tareas: TareasCuentasService,
  envio: EnvioEnlacesService,
  aviso: AvisoCuenta,
  direcciones: readonly string[],
): void {
  for (const direccion of new Set(direcciones)) {
    tareas.lanzar(`aviso ${aviso}`, function () {
      return envio.avisar(aviso, direccion);
    });
  }
}
