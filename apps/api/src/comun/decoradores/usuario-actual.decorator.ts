import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { SolicitudAutenticada, UsuarioAutenticado } from '../tipos/solicitud-autenticada';

export const UsuarioActual = createParamDecorator(function (
  _datos: unknown,
  contexto: ExecutionContext,
): UsuarioAutenticado | undefined {
  return contexto.switchToHttp().getRequest<SolicitudAutenticada>().usuario;
});
