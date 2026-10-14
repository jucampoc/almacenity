import { SetMetadata } from '@nestjs/common';
import type { Permiso as CodigoPermiso } from '@almacenity/tipos';

export const CLAVE_PERMISOS = 'permisos';

export function Permiso(...permisos: CodigoPermiso[]) {
  return SetMetadata(CLAVE_PERMISOS, permisos);
}
