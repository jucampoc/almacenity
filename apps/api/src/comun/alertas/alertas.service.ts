import { Injectable, Logger } from '@nestjs/common';

export type EventoAlerta =
  'auditoria_no_registrada' | 'limitador_no_disponible' | 'limite_operacion_alcanzado';

export type DatosAlerta = Record<string, string | number>;

export const INTERVALO_ALERTAS_AGRUPADAS_MS = 60_000;

@Injectable()
export class AlertasService {
  private readonly registro = new Logger('Alertas');
  private readonly agrupadas = new Map<string, { emitida: number; omitidas: number }>();

  emitir(evento: EventoAlerta, datos: DatosAlerta = {}): void {
    this.registro.error(
      JSON.stringify({ ...datos, alerta: evento, fecha: new Date().toISOString() }),
    );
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
