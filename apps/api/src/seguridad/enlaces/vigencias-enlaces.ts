import type { PropositoEnlaceCuenta } from '../../generated/prisma/client';

const HORA_MS = 60 * 60_000;

export const VIGENCIA_ENLACE_MS: Record<PropositoEnlaceCuenta, number> = {
  invitacion_primer_administrador: 24 * HORA_MS,
  invitacion_empleado: 72 * HORA_MS,
  restablecimiento_contrasena: HORA_MS,
  cambio_correo: HORA_MS,
};

export const PROPOSITOS_INVITACION: PropositoEnlaceCuenta[] = [
  'invitacion_primer_administrador',
  'invitacion_empleado',
];

export function normalizarCorreoCuenta(correo: string): string {
  return correo.trim().toLowerCase();
}
