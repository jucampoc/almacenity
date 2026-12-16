export type AccionSoporteAvisos = 'cierre_aviso' | 'reanudacion_cola';

export type CodigoRechazoAccion =
  | 'sin_permiso'
  | 'sin_reautenticacion'
  | 'objeto_inexistente'
  | 'estado_no_admitido'
  | 'plazo_proveedor'
  | 'sin_evidencia'
  | 'motivo_no_admitido';

export const VARIABLE_REPETICION_RECHAZOS = 'SOPORTE_RECHAZOS_REPETICION_MINUTOS';
export const VARIABLES_MAXIMO_RECHAZOS: Record<AccionSoporteAvisos, string> = {
  cierre_aviso: 'SOPORTE_RECHAZOS_CIERRE_MAXIMO_DIARIO',
  reanudacion_cola: 'SOPORTE_RECHAZOS_REANUDACION_MAXIMO_DIARIO',
};
export const REPETICION_RECHAZOS_INICIAL_MIN = 5;
export const MAXIMO_RECHAZOS_INICIAL: Record<AccionSoporteAvisos, number> = {
  cierre_aviso: 40,
  reanudacion_cola: 24,
};
export const REPETICION_RECHAZOS_MAYOR_MIN = 1440;
export const MAXIMO_RECHAZOS_MAYOR = 1000;

export function leerTopeRechazos(
  variable: string,
  valor: string | undefined,
  inicial: number,
  mayor: number,
): number {
  const texto = (valor ?? '').trim();
  if (texto === '') {
    return inicial;
  }
  const tope = /^\d{1,4}$/.test(texto) ? Number(texto) : 0;
  if (tope < 1 || tope > mayor) {
    throw new Error(`${variable} debe ser un entero entre 1 y ${mayor}.`);
  }
  return tope;
}

const PATRON_UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const ENTERO_MAXIMO = 2_147_483_647;

export function esObjetoRegistrable(accion: AccionSoporteAvisos, objeto: unknown): boolean {
  if (typeof objeto !== 'string') {
    return false;
  }
  return accion === 'cierre_aviso'
    ? /^\d{1,10}$/.test(objeto) && Number(objeto) <= ENTERO_MAXIMO
    : PATRON_UUID.test(objeto);
}
