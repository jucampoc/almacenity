import { SetMetadata } from '@nestjs/common';

export const CLAVE_SOLO_SESION = 'soloSesion';

export function SoloSesion() {
  return SetMetadata(CLAVE_SOLO_SESION, true);
}
