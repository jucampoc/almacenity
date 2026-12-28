import { ForbiddenException } from '@nestjs/common';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';

export const MENSAJE_ENLACES_SOLO_ADMINISTRADOR =
  'Solo el Administrador de la empresa gestiona sus páginas públicas y su dirección.';

export function exigirAdministradorDeEmpresa(usuario: UsuarioAutenticado): number {
  if (usuario.clase !== 'dueno') {
    throw new ForbiddenException(MENSAJE_ENLACES_SOLO_ADMINISTRADOR);
  }
  return usuario.empresaId;
}
