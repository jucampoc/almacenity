import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Permiso } from '@almacenity/tipos';
import { CLAVE_PERMISOS } from '../decoradores/permiso.decorator';
import { CLAVE_PUBLICO } from '../decoradores/publico.decorator';
import { MENSAJE_SIN_PERMISO } from '../mensajes';
import type { SolicitudAutenticada } from '../tipos/solicitud-autenticada';

@Injectable()
export class PermisosGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(contexto: ExecutionContext): boolean {
    const objetivos = [contexto.getHandler(), contexto.getClass()];
    const esPublico = this.reflector.getAllAndOverride<boolean>(CLAVE_PUBLICO, objetivos);
    const requeridos = this.reflector.getAllAndOverride<Permiso[]>(CLAVE_PERMISOS, objetivos);
    if (esPublico || !requeridos || requeridos.length === 0) {
      return true;
    }
    const usuario = contexto.switchToHttp().getRequest<SolicitudAutenticada>().usuario;
    if (
      usuario &&
      requeridos.some(function (permiso) {
        return usuario.permisos.includes(permiso);
      })
    ) {
      return true;
    }
    throw new ForbiddenException(MENSAJE_SIN_PERMISO);
  }
}
