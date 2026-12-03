import { ForbiddenException } from '@nestjs/common';
import type { ClaseUsuario } from '@almacenity/tipos';
import type { UsuarioAutenticado } from '../comun/tipos/solicitud-autenticada';

export const MENSAJE_SOLO_ADMINISTRACION =
  'Solo el Administrador de la empresa puede administrar roles y usuarios';

export const MENSAJE_ROL_DE_DESARROLLADOR =
  'El rol de un desarrollador no se asigna ni se cambia desde una empresa';

const CLASES_ADMINISTRADORAS: readonly ClaseUsuario[] = ['dueno'];

export function administraEmpresa(actor: Pick<UsuarioAutenticado, 'clase'>): boolean {
  return CLASES_ADMINISTRADORAS.includes(actor.clase);
}

export function exigirAdministracionDeEmpresa(actor: Pick<UsuarioAutenticado, 'clase'>): void {
  if (!administraEmpresa(actor)) {
    throw new ForbiddenException(MENSAJE_SOLO_ADMINISTRACION);
  }
}
