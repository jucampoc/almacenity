import type { FallosRegistrados } from './almacen-limites';

export const VENTANA_FALLOS_PLATAFORMA_MS = 15 * 60_000;
export const FALLOS_POR_IDENTIFICADOR = 5;
export const FALLOS_POR_IP_POR_DEFECTO = 30;
export const VARIABLE_FALLOS_POR_IP = 'PLATAFORMA_FALLOS_POR_IP';
export const PREFIJO_CLAVES_PLATAFORMA = 'plataforma';
export const DEMORAS_PROGRESIVAS_MS = [0, 0, 1_000, 2_000];

export function claveDeIdentificador(tipo: 'correo' | 'operador', valor: string): string {
  return `${PREFIJO_CLAVES_PLATAFORMA}:${tipo}:${valor}`;
}

export function claveDeIp(ip: string): string {
  return `${PREFIJO_CLAVES_PLATAFORMA}:ip:${ip}`;
}

export function esperaRestanteMs(
  registro: FallosRegistrados | null,
  limite: number,
  ventanaMs: number,
  progresiva: boolean,
  ahora: number,
): number {
  if (!registro) {
    return 0;
  }
  const finVentana = registro.inicio + ventanaMs;
  if (registro.fallos >= limite) {
    return Math.max(0, finVentana - ahora);
  }
  if (!progresiva) {
    return 0;
  }
  const demora = DEMORAS_PROGRESIVAS_MS[registro.fallos - 1] ?? 0;
  return Math.max(0, Math.min(registro.ultimo + demora, finVentana) - ahora);
}
