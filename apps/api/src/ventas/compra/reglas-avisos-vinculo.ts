import {
  FALLOS_POR_CUENTA,
  VENTANA_FALLOS_CUENTAS_MS,
} from '../../seguridad/limites-cuentas/reglas-limites-cuentas';

export const VARIABLE_ESPERAS_AVISOS = 'AVISOS_VINCULO_ESPERAS_SEGUNDOS';
export const MAXIMO_INTENTOS_AVISO = FALLOS_POR_CUENTA;
export const INTERVALO_AVISOS_MS = 60_000;
export const ESPERA_MINIMA_AVISO_S = INTERVALO_AVISOS_MS / 1000;
export const ESPERA_MAXIMA_AVISO_S = VENTANA_FALLOS_CUENTAS_MS / 1000;
export const MENSAJE_ESPERAS_AVISOS_NO_VALIDAS =
  `${VARIABLE_ESPERAS_AVISOS} debe tener entre 1 y ${MAXIMO_INTENTOS_AVISO - 1} enteros separados por comas, ` +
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
  if (!validas || segundos.length >= MAXIMO_INTENTOS_AVISO) {
    throw new Error(MENSAJE_ESPERAS_AVISOS_NO_VALIDAS);
  }
  return segundos.map(function (espera) {
    return espera * 1000;
  });
}
