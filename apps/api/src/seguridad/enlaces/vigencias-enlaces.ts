import type { PropositoEnlaceCuenta } from '../../generated/prisma/client';

const MINUTO_MS = 60_000;
const HORA_MS = 60 * MINUTO_MS;

export const VIGENCIA_ENLACE_MS: Record<PropositoEnlaceCuenta, number> = {
  invitacion_primer_administrador: 24 * HORA_MS,
  invitacion_empleado: 72 * HORA_MS,
  restablecimiento_contrasena: HORA_MS,
  cambio_correo: HORA_MS,
  registro_cliente: 30 * MINUTO_MS,
  migracion_cuenta: 72 * HORA_MS,
  recuperacion_cuenta: HORA_MS,
};

export const PROPOSITOS_ACTIVACION: PropositoEnlaceCuenta[] = [
  'invitacion_primer_administrador',
  'invitacion_empleado',
  'registro_cliente',
];

export const PROPOSITO_MIGRACION: PropositoEnlaceCuenta = 'migracion_cuenta';

export function normalizarCorreoCuenta(correo: string): string {
  return correo.trim().toLowerCase();
}
