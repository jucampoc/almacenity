export const VENTANA_FALLOS_CUENTAS_MS = 15 * 60_000;
export const FALLOS_POR_CUENTA = 5;
export const PREFIJO_CLAVES_CUENTAS = 'cuentas';

export const OPERACIONES_LIMITADAS = [
  'inicio_sesion',
  'reautenticacion',
  'verificacion_mfa',
  'registro_cliente',
  'verificacion_correo',
  'reclamo_perfil',
] as const;
export type OperacionLimitada = (typeof OPERACIONES_LIMITADAS)[number];
export const OPERACIONES_DE_CAPACIDAD: readonly OperacionLimitada[] = [
  'registro_cliente',
  'reclamo_perfil',
];
export type AmbitoConfigurable = 'ip' | 'operacion';
export type AmbitoLimiteCuentas = 'cuenta' | AmbitoConfigurable;

export function variableDeLimite(operacion: OperacionLimitada, ambito: AmbitoConfigurable): string {
  return `LIMITES_CUENTAS_${operacion.toUpperCase()}_POR_${ambito.toUpperCase()}`;
}

export function claveDeCuentas(
  operacion: OperacionLimitada,
  ambito: AmbitoLimiteCuentas,
  valor: string,
): string {
  return `${PREFIJO_CLAVES_CUENTAS}:${operacion}:${ambito}:${valor}`;
}

export function leerUmbral(variable: string, valor: string | undefined): number | null {
  if (valor === undefined || valor.trim() === '') {
    return null;
  }
  const numero = Number(valor);
  if (!Number.isInteger(numero) || numero < 1) {
    throw new Error(`${variable} debe ser un entero mayor o igual que 1.`);
  }
  return numero;
}
