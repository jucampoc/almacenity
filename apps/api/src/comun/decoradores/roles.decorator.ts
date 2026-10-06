import { SetMetadata } from '@nestjs/common';
import type { Rol } from '@almacenity/tipos';

export const CLAVE_ROLES = 'roles';

export function Roles(...roles: Rol[]) {
  return SetMetadata(CLAVE_ROLES, roles);
}
