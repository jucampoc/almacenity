import type { ConfigService } from '@nestjs/config';
import { leerUmbral } from '../limites-cuentas/reglas-limites-cuentas';

export const VENTANA_CAPACIDAD_GLOBAL_MS = 60 * 60_000;
export const VENTANA_EXCEDENTE_DESTINATARIO_MS = 24 * 60 * 60_000;
export const VARIABLE_CAPACIDAD_GLOBAL = 'CORREO_CAPACIDAD_GLOBAL_POR_HORA';
export const VARIABLE_CAPACIDAD_EXCEDENTE = 'CORREO_CAPACIDAD_EXCEDENTE_POR_HORA';
export const MENSAJE_CAPACIDAD_OBLIGATORIA = `En producción hay que definir ${VARIABLE_CAPACIDAD_GLOBAL} y ${VARIABLE_CAPACIDAD_EXCEDENTE}, calibradas con métricas y con el límite del proveedor.`;
export const MENSAJE_EXCEDENTE_INVALIDO = `${VARIABLE_CAPACIDAD_EXCEDENTE} necesita ${VARIABLE_CAPACIDAD_GLOBAL} y debe ser menor.`;

const PREFIJO = 'capacidad';
export const CLAVE_CAPACIDAD_GLOBAL = `${PREFIJO}:global`;
export const CLAVE_CAPACIDAD_EXCEDENTE = `${PREFIJO}:excedente`;

export type ParteCapacidad = 'origen' | 'destinatario';

export function claveDeParte(
  operacion: string,
  parte: ParteCapacidad,
  empresa: string,
  valor: string,
): string {
  return `${PREFIJO}:${operacion}:${parte}:${JSON.stringify([empresa, valor])}`;
}

export function claveExcedenteDestinatario(
  operacion: string,
  empresa: string,
  destinatario: string,
): string {
  return `${PREFIJO}:excedente:${operacion}:${JSON.stringify([empresa, destinatario])}`;
}

export interface CapacidadGlobal {
  global: number | null;
  excedente: number | null;
}

export function leerCapacidadGlobal(configuracion: ConfigService): CapacidadGlobal {
  const global = leerUmbral(
    VARIABLE_CAPACIDAD_GLOBAL,
    configuracion.get<string>(VARIABLE_CAPACIDAD_GLOBAL),
  );
  const excedente = leerUmbral(
    VARIABLE_CAPACIDAD_EXCEDENTE,
    configuracion.get<string>(VARIABLE_CAPACIDAD_EXCEDENTE),
  );
  if (
    configuracion.get<string>('NODE_ENV') === 'production' &&
    (global === null || excedente === null)
  ) {
    throw new Error(MENSAJE_CAPACIDAD_OBLIGATORIA);
  }
  if (excedente !== null && (global === null || excedente >= global)) {
    throw new Error(MENSAJE_EXCEDENTE_INVALIDO);
  }
  return { global, excedente };
}
