import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { SesionPlataformaActual } from '../autenticacion/solicitud-plataforma';
import { hashDeIdentificadorSesion } from '../sesiones/sesiones-plataforma.service';
import { RechazosSoporteRepository } from './rechazos-soporte.repository';
import {
  esObjetoRegistrable,
  leerTopeRechazos,
  MAXIMO_RECHAZOS_INICIAL,
  MAXIMO_RECHAZOS_MAYOR,
  REPETICION_RECHAZOS_INICIAL_MIN,
  REPETICION_RECHAZOS_MAYOR_MIN,
  VARIABLE_REPETICION_RECHAZOS,
  VARIABLES_MAXIMO_RECHAZOS,
  type AccionSoporteAvisos,
  type CodigoRechazoAccion,
} from './reglas-rechazos-soporte';

export const MENSAJE_RECHAZO_ACCION_SIN_REGISTRAR =
  'No se pudo registrar el rechazo de una acción del soporte. La acción se rechazó igual.';

@Injectable()
export class RechazosSoporteService {
  private readonly registro = new Logger('RechazosSoporte');
  private readonly repeticionMinutos: number;
  private readonly maximos: Record<AccionSoporteAvisos, number>;

  constructor(
    private readonly repositorio: RechazosSoporteRepository,
    configuracion: ConfigService,
  ) {
    function maximoDe(accion: AccionSoporteAvisos): number {
      const variable = VARIABLES_MAXIMO_RECHAZOS[accion];
      return leerTopeRechazos(
        variable,
        configuracion.get<string>(variable),
        MAXIMO_RECHAZOS_INICIAL[accion],
        MAXIMO_RECHAZOS_MAYOR,
      );
    }
    this.repeticionMinutos = leerTopeRechazos(
      VARIABLE_REPETICION_RECHAZOS,
      configuracion.get<string>(VARIABLE_REPETICION_RECHAZOS),
      REPETICION_RECHAZOS_INICIAL_MIN,
      REPETICION_RECHAZOS_MAYOR_MIN,
    );
    this.maximos = {
      cierre_aviso: maximoDe('cierre_aviso'),
      reanudacion_cola: maximoDe('reanudacion_cola'),
    };
  }

  async registrar(
    sesion: SesionPlataformaActual,
    accion: AccionSoporteAvisos,
    objeto: unknown,
    codigo: CodigoRechazoAccion,
  ): Promise<void> {
    if (!esObjetoRegistrable(accion, objeto)) {
      return;
    }
    try {
      await this.repositorio.registrar(hashDeIdentificadorSesion(sesion.identificador), {
        accion,
        objeto: objeto as string,
        codigo,
        repeticionMinutos: this.repeticionMinutos,
        maximoDiario: this.maximos[accion],
      });
    } catch {
      this.registro.warn(MENSAJE_RECHAZO_ACCION_SIN_REGISTRAR);
    }
  }
}
