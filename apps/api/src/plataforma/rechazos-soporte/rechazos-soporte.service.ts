import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AlertasService } from '../../comun/alertas/alertas.service';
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

@Injectable()
export class RechazosSoporteService {
  private readonly repeticionMinutos: number;
  private readonly maximos: Record<AccionSoporteAvisos, number>;

  constructor(
    private readonly repositorio: RechazosSoporteRepository,
    private readonly alertas: AlertasService,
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
      this.alertas.emitir('auditoria_no_registrada', {
        registro: 'rechazos_accion_soporte',
        accion,
        codigo,
      });
    }
  }
}
