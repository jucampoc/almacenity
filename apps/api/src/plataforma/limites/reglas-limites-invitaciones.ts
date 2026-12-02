export const VENTANA_EMISIONES_INVITACION_MS = 60 * 60_000;
export const VENTANA_FALLOS_ACEPTACION_MS = 15 * 60_000;
export const PREFIJO_CLAVES_INVITACIONES = 'invitaciones';

export type AmbitoEmision = 'ip' | 'empresa' | 'telefono';
export type AmbitoAceptacion = 'ip' | 'empresa' | 'telefono' | 'invitacion';

export const VARIABLES_EMISION: Record<AmbitoEmision, string> = {
  ip: 'INVITACIONES_EMISIONES_POR_IP',
  empresa: 'INVITACIONES_EMISIONES_POR_EMPRESA',
  telefono: 'INVITACIONES_EMISIONES_POR_TELEFONO',
};

export const VARIABLES_ACEPTACION: Record<AmbitoAceptacion, string> = {
  ip: 'INVITACIONES_FALLOS_ACEPTACION_POR_IP',
  empresa: 'INVITACIONES_FALLOS_ACEPTACION_POR_EMPRESA',
  telefono: 'INVITACIONES_FALLOS_ACEPTACION_POR_TELEFONO',
  invitacion: 'INVITACIONES_FALLOS_ACEPTACION_POR_INVITACION',
};

export const LIMITES_EMISION_POR_DEFECTO: Record<AmbitoEmision, number> = {
  ip: 20,
  empresa: 5,
  telefono: 5,
};

export const LIMITES_ACEPTACION_POR_DEFECTO: Record<AmbitoAceptacion, number> = {
  ip: 30,
  empresa: 10,
  telefono: 5,
  invitacion: 5,
};

export function claveDeInvitaciones(
  operacion: 'emision' | 'aceptacion',
  ambito: string,
  valor: string,
): string {
  return `${PREFIJO_CLAVES_INVITACIONES}:${operacion}:${ambito}:${valor}`;
}

export function leerLimite(variable: string, valor: string | undefined, omision: number): number {
  if (valor === undefined || valor.trim() === '') {
    return omision;
  }
  const numero = Number(valor);
  if (!Number.isInteger(numero) || numero < 1) {
    throw new Error(`${variable} debe ser un entero mayor o igual que 1.`);
  }
  return numero;
}
