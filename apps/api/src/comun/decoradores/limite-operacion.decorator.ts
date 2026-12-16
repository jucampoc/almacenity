import { SetMetadata } from '@nestjs/common';

export const OPERACIONES_SENSIBLES = [
  'inicio_sesion',
  'registro',
  'activacion',
  'restablecimiento',
  'credenciales_propias',
  'mfa',
  'invitacion',
  'reclamo_perfil',
  'sesion_operador',
  'soporte',
] as const;
export type OperacionSensible = (typeof OPERACIONES_SENSIBLES)[number];

export const CLAVE_LIMITE_OPERACION = 'limiteOperacion';

export function LimiteOperacion(operacion: OperacionSensible) {
  return SetMetadata(CLAVE_LIMITE_OPERACION, operacion);
}

export const OPERACIONES_CON_IDENTIFICADOR = OPERACIONES_SENSIBLES.filter(function (operacion) {
  return operacion !== 'activacion';
});

export type TipoIdentificadorLimite =
  'cuenta' | 'operador' | 'correo_empresa' | 'correo_operador' | 'telefono';

export const CLAVE_IDENTIFICADOR_LIMITE = 'identificadorLimite';

export function IdentificadorLimite(tipo: TipoIdentificadorLimite) {
  return SetMetadata(CLAVE_IDENTIFICADOR_LIMITE, tipo);
}
