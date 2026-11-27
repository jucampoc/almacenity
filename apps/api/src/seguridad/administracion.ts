import { ForbiddenException } from '@nestjs/common';
import type { ClaseUsuario } from '@almacenity/tipos';
import type { UsuarioAutenticado } from '../comun/tipos/solicitud-autenticada';

export const MENSAJE_SOLO_ADMINISTRACION =
  'Solo el dueño o un desarrollador de la empresa pueden administrar roles y usuarios';

export const MENSAJE_ROL_DE_DESARROLLADOR =
  'El rol de un desarrollador no se asigna ni se cambia desde una empresa';

const CLASES_ADMINISTRADORAS: readonly ClaseUsuario[] = ['dueno', 'desarrollador'];

export function administraEmpresa(actor: Pick<UsuarioAutenticado, 'clase'>): boolean {
  return CLASES_ADMINISTRADORAS.includes(actor.clase);
}

export function exigirAdministracionDeEmpresa(actor: Pick<UsuarioAutenticado, 'clase'>): void {
  if (!administraEmpresa(actor)) {
    throw new ForbiddenException(MENSAJE_SOLO_ADMINISTRACION);
  }
}
