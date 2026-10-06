import { SetMetadata } from '@nestjs/common';

export const CLAVE_PUBLICO = 'publico';

export function Publico() {
  return SetMetadata(CLAVE_PUBLICO, true);
}
