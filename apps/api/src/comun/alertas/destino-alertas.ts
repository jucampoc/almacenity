import type { ConfigService } from '@nestjs/config';

export const DESTINO_ALERTAS = Symbol('DESTINO_ALERTAS');
export const VARIABLE_DESTINO_ALERTAS = 'ALERTAS_DESTINO';
export const MENSAJE_DESTINO_DESCONOCIDO = `${VARIABLE_DESTINO_ALERTAS} debe quedar vacío: todavía no hay ningún adaptador de alertas.`;

export type AlertaOperativa = Readonly<Record<string, string | number>> & {
  readonly alerta: string;
  readonly fecha: string;
};

export interface DestinoAlertas {
  entregar(alerta: AlertaOperativa): Promise<void>;
}

export function crearDestinoAlertas(configuracion: ConfigService): DestinoAlertas | null {
  if ((configuracion.get<string>(VARIABLE_DESTINO_ALERTAS) ?? '').trim() !== '') {
    throw new Error(MENSAJE_DESTINO_DESCONOCIDO);
  }
  return null;
}
