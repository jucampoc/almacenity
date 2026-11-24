import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { SeguridadService } from '../../seguridad/seguridad.service';
import { fijarSesionEnContexto } from '../contexto/contexto-peticion';
import { CLAVE_PUBLICO } from '../decoradores/publico.decorator';
import { MENSAJE_SESION_INVALIDA } from '../mensajes';
import type { SolicitudAutenticada } from '../tipos/solicitud-autenticada';

@Injectable()
export class AutenticacionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly seguridad: SeguridadService,
  ) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const esPublico = this.reflector.getAllAndOverride<boolean>(CLAVE_PUBLICO, [
      contexto.getHandler(),
      contexto.getClass(),
    ]);
    if (esPublico) {
      return true;
    }
    const solicitud = contexto.switchToHttp().getRequest<SolicitudAutenticada>();
    const [tipo, token] = (solicitud.headers.authorization ?? '').split(' ');
    if (tipo !== 'Bearer' || !token) {
      throw new UnauthorizedException(MENSAJE_SESION_INVALIDA);
    }
    const vigente = await this.seguridad.validarSesion(token);
    if (!vigente) {
      throw new UnauthorizedException(MENSAJE_SESION_INVALIDA);
    }
    fijarSesionEnContexto(vigente.sub, vigente.empresaId);
    solicitud.usuario = vigente;
    return true;
  }
}
