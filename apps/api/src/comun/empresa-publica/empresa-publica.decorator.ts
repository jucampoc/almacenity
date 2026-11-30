import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { EmpresaPublica } from './empresa-publica.repository';
import type { SolicitudConEmpresaPublica } from './empresa-publica.guard';

export const EmpresaDelHost = createParamDecorator(function (
  _dato: unknown,
  contexto: ExecutionContext,
): EmpresaPublica {
  const empresa = contexto.switchToHttp().getRequest<SolicitudConEmpresaPublica>().empresaPublica;
  if (!empresa) {
    throw new Error('Falta EmpresaPublicaGuard en la ruta pública.');
  }
  return empresa;
});
