import type { PropositoEnlaceCuenta } from '../../generated/prisma/client';

export const VENTANA_EMISIONES_ENLACE_MS = 60 * 60_000;
export const VENTANA_FALLOS_CONSUMO_ENLACE_MS = 15 * 60_000;
export const PREFIJO_CLAVES_ENLACES = 'enlaces';

export type AmbitoEmisionEnlace = 'ip' | 'empresa' | 'cuenta';
export type AmbitoConsumoEnlace = 'ip' | 'empresa';

export const VARIABLES_EMISION_ENLACE: Record<AmbitoEmisionEnlace, string> = {
  ip: 'ENLACES_EMISIONES_POR_IP',
  empresa: 'ENLACES_EMISIONES_POR_EMPRESA',
  cuenta: 'ENLACES_EMISIONES_POR_CUENTA',
};

export const VARIABLES_CONSUMO_ENLACE: Record<AmbitoConsumoEnlace, string> = {
  ip: 'ENLACES_FALLOS_CONSUMO_POR_IP',
  empresa: 'ENLACES_FALLOS_CONSUMO_POR_EMPRESA',
};

export const LIMITES_EMISION_ENLACE_POR_DEFECTO: Record<AmbitoEmisionEnlace, number> = {
  ip: 20,
  empresa: 50,
  cuenta: 5,
};

export const LIMITES_CONSUMO_ENLACE_POR_DEFECTO: Record<AmbitoConsumoEnlace, number> = {
  ip: 30,
  empresa: 100,
};

export function claveDeEnlaces(
  proposito: PropositoEnlaceCuenta,
  operacion: 'emision' | 'consumo',
  ambito: string,
  valor: string,
): string {
  return `${PREFIJO_CLAVES_ENLACES}:${proposito}:${operacion}:${ambito}:${valor}`;
}
