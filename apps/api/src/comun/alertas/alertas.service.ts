import { Inject, Injectable, Logger, OnApplicationBootstrap, Optional } from '@nestjs/common';
import { DESTINO_ALERTAS, type AlertaOperativa, type DestinoAlertas } from './destino-alertas';

export type EventoAlerta =
  | 'auditoria_no_registrada'
  | 'limitador_no_disponible'
  | 'limite_operacion_alcanzado'
  | 'deteccion_acceso'
  | 'tarea_cuentas_fallida'
  | 'sin_destino_externo'
  | 'alerta_no_entregada';

export type DatosAlerta = Record<string, string | number>;

export const INTERVALO_ALERTAS_AGRUPADAS_MS = 60_000;

@Injectable()
export class AlertasService implements OnApplicationBootstrap {
  private readonly registro = new Logger('Alertas');
  private readonly agrupadas = new Map<string, { emitida: number; omitidas: number }>();

  constructor(
    @Optional() @Inject(DESTINO_ALERTAS) private readonly destino: DestinoAlertas | null = null,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.destino && process.env.NODE_ENV === 'production') {
      this.escribir('sin_destino_externo', {});
    }
  }

  emitir(evento: EventoAlerta, datos: DatosAlerta = {}): void {
    const alerta = this.escribir(evento, datos);
    if (this.destino) {
      void this.entregar(this.destino, alerta);
    }
  }

  private escribir(evento: EventoAlerta, datos: DatosAlerta): AlertaOperativa {
    const alerta = { ...datos, alerta: evento, fecha: new Date().toISOString() };
    this.registro.error(JSON.stringify(alerta));
    return alerta;
  }

  private async entregar(destino: DestinoAlertas, alerta: AlertaOperativa): Promise<void> {
    try {
      await destino.entregar(alerta);
    } catch {
      this.escribir('alerta_no_entregada', { evento: alerta.alerta });
    }
  }

  emitirAgrupada(evento: EventoAlerta, datos: DatosAlerta): void {
    const clave = JSON.stringify([evento, datos]);
    const ahora = Date.now();
    const anterior = this.agrupadas.get(clave);
    if (anterior && ahora - anterior.emitida < INTERVALO_ALERTAS_AGRUPADAS_MS) {
      anterior.omitidas += 1;
      return;
    }
    this.agrupadas.set(clave, { emitida: ahora, omitidas: 0 });
    this.emitir(evento, { ...datos, omitidasAntes: anterior?.omitidas ?? 0 });
  }
}
