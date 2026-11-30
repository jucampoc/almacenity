import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import type { EmpresaPublica } from './empresa-publica.repository';
import { EmpresaPublicaService } from './empresa-publica.service';

export interface SolicitudConEmpresaPublica extends Request {
  empresaPublica?: EmpresaPublica;
}

@Injectable()
export class EmpresaPublicaGuard implements CanActivate {
  constructor(private readonly empresas: EmpresaPublicaService) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const solicitud = contexto.switchToHttp().getRequest<SolicitudConEmpresaPublica>();
    solicitud.empresaPublica = await this.empresas.exigirPublica(solicitud.hostname);
    return true;
  }
}
