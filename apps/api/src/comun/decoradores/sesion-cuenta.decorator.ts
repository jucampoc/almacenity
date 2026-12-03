import { SetMetadata } from '@nestjs/common';

export const CLAVE_SESION_CUENTA = 'sesionCuenta';

export function SesionCuenta() {
  return SetMetadata(CLAVE_SESION_CUENTA, true);
}
