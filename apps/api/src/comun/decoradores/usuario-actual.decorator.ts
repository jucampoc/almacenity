import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { CargaToken } from '@almacenity/tipos';
import type { SolicitudAutenticada } from '../tipos/solicitud-autenticada';

export const UsuarioActual = createParamDecorator(function (
  _datos: unknown,
  contexto: ExecutionContext,
): CargaToken | undefined {
  return contexto.switchToHttp().getRequest<SolicitudAutenticada>().usuario;
});
