import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { SesionDeCuenta, SolicitudAutenticada } from '../tipos/solicitud-autenticada';

export const SesionCuentaActual = createParamDecorator(function (
  _datos: unknown,
  contexto: ExecutionContext,
): SesionDeCuenta | undefined {
  return contexto.switchToHttp().getRequest<SolicitudAutenticada>().sesionCuenta;
});
