import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Rol } from '@almacenity/tipos';
import { CLAVE_PUBLICO } from '../decoradores/publico.decorator';
import { CLAVE_ROLES } from '../decoradores/roles.decorator';
import { MENSAJE_SIN_PERMISO } from '../mensajes';
import type { SolicitudAutenticada } from '../tipos/solicitud-autenticada';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(contexto: ExecutionContext): boolean {
    const objetivos = [contexto.getHandler(), contexto.getClass()];
    const esPublico = this.reflector.getAllAndOverride<boolean>(CLAVE_PUBLICO, objetivos);
    const rolesPermitidos = this.reflector.getAllAndOverride<Rol[]>(CLAVE_ROLES, objetivos);
    if (esPublico || !rolesPermitidos || rolesPermitidos.length === 0) {
      return true;
    }
    const usuario = contexto.switchToHttp().getRequest<SolicitudAutenticada>().usuario;
    if (usuario && (usuario.rol === 'dueno' || rolesPermitidos.includes(usuario.rol))) {
      return true;
    }
    throw new ForbiddenException(MENSAJE_SIN_PERMISO);
  }
}
