import type { BloqueoAvisos } from '@almacenity/tipos';

export const VARIABLE_ESPERAS_AVISOS = 'AVISOS_VINCULO_ESPERAS_SEGUNDOS';
export const ESPERAS_INICIALES_AVISOS = '60,300,900,3600,21600';
export const INTERVALO_AVISOS_MS = 60_000;
export const ESPERA_MINIMA_AVISO_S = INTERVALO_AVISOS_MS / 1000;
export const ESPERA_MAXIMA_AVISO_S = 21_600;
export const MAXIMO_ESPERAS_AVISO = 5;
export const VARIACION_MAXIMA_ESPERA = 0.2;
export const PLAZO_MAXIMO_AUTOMATICO_MS = 86_400_000;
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
  azar: number,
): number {
  const programada = esperasMs[Math.min(intentos, esperasMs.length) - 1];
  return Math.floor(programada * (1 + azar * VARIACION_MAXIMA_ESPERA));
}

export function exigeRevision(plazoMs: number | null): boolean {
  return plazoMs !== null && plazoMs > PLAZO_MAXIMO_AUTOMATICO_MS;
}

export const VARIABLE_AVISOS_POR_MINUTO = 'AVISOS_VINCULO_POR_MINUTO';
export const AVISOS_POR_MINUTO_INICIAL = 20;
export const MAXIMO_AVISOS_POR_MINUTO = 1000;
export const MENSAJE_AVISOS_POR_MINUTO_NO_VALIDOS = `${VARIABLE_AVISOS_POR_MINUTO} debe ser un entero entre 1 y ${MAXIMO_AVISOS_POR_MINUTO}.`;

export function leerAvisosPorMinuto(valor: string | undefined): number {
  const texto = (valor ?? '').trim();
  if (texto === '') {
    return AVISOS_POR_MINUTO_INICIAL;
  }
  const maximo = /^\d{1,4}$/.test(texto) ? Number(texto) : 0;
  if (maximo < 1 || maximo > MAXIMO_AVISOS_POR_MINUTO) {
    throw new Error(MENSAJE_AVISOS_POR_MINUTO_NO_VALIDOS);
  }
  return maximo;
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
