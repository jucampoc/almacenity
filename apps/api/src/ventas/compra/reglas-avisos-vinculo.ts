import type { BloqueoAvisos } from '@almacenity/tipos';

export const VARIABLE_ESPERAS_AVISOS = 'AVISOS_VINCULO_ESPERAS_SEGUNDOS';
export const ESPERAS_INICIALES_AVISOS = '60,300,900,3600,21600';
export const INTERVALO_AVISOS_MS = 60_000;
export const ESPERA_MINIMA_AVISO_S = INTERVALO_AVISOS_MS / 1000;
export const ESPERA_MAXIMA_AVISO_S = 21_600;
export const MAXIMO_ESPERAS_AVISO = 5;
export const VARIACION_MAXIMA_ESPERA = 0.2;
export const RETRY_AFTER_MAXIMO_S = 31_536_000;
export const MENSAJE_ESPERAS_AVISOS_NO_VALIDAS =
  `${VARIABLE_ESPERAS_AVISOS} debe tener entre 1 y ${MAXIMO_ESPERAS_AVISO} enteros separados por comas, ` +
  `sin disminuir y entre ${ESPERA_MINIMA_AVISO_S} y ${ESPERA_MAXIMA_AVISO_S} segundos.`;

export function leerEsperasAvisos(valor: string | undefined): number[] | null {
  if (valor === undefined || valor.trim() === '') {
    return null;
  }
  const segundos = valor.split(',').map(function (parte) {
    return /^\d+$/.test(parte.trim()) ? Number(parte) : NaN;
  });
  const validas = segundos.every(function (espera, indice) {
    return (
      espera >= ESPERA_MINIMA_AVISO_S &&
      espera <= ESPERA_MAXIMA_AVISO_S &&
      (indice === 0 || espera >= segundos[indice - 1])
    );
  });
  if (!validas || segundos.length > MAXIMO_ESPERAS_AVISO) {
    throw new Error(MENSAJE_ESPERAS_AVISOS_NO_VALIDAS);
  }
  return segundos.map(function (espera) {
    return espera * 1000;
  });
}

export function maximoIntentosAviso(esperasMs: readonly number[]): number {
  return esperasMs.length + 1;
}

export function esperaDeReintentoMs(
  esperasMs: readonly number[],
  intentos: number,
  retryAfterSegundos: number | undefined,
  azar: number,
): number {
  const programada = esperasMs[Math.min(intentos, esperasMs.length) - 1];
  const variada = Math.floor(programada * (1 + azar * VARIACION_MAXIMA_ESPERA));
  const pedida =
    retryAfterSegundos !== undefined && retryAfterSegundos <= RETRY_AFTER_MAXIMO_S
      ? Math.ceil(retryAfterSegundos * 1000)
      : 0;
  return Math.max(variada, pedida);
}

export function claveDeEntrega(identificador: string, generacion: number): string {
  return `${identificador}:${generacion}`;
}

export function bloqueoDeAvisos(
  esperasMs: readonly number[] | null,
  canalDisponible: boolean,
): BloqueoAvisos | null {
  if (!esperasMs) {
    return 'sin_calendario';
  }
  return canalDisponible ? null : 'sin_canal';
}
