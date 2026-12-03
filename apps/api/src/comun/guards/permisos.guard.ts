import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Permiso } from '@almacenity/tipos';
import { CLAVE_PERMISOS, CLAVE_PERMISOS_TODOS } from '../decoradores/permiso.decorator';
import { CLAVE_RUTA_PLATAFORMA } from '../decoradores/plataforma.decorator';
import { CLAVE_PUBLICO } from '../decoradores/publico.decorator';
import { CLAVE_SOLO_SESION } from '../decoradores/solo-sesion.decorator';
import { MENSAJE_SIN_PERMISO } from '../mensajes';
import type { SolicitudAutenticada } from '../tipos/solicitud-autenticada';

@Injectable()
export class PermisosGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(contexto: ExecutionContext): boolean {
    const objetivos = [contexto.getHandler(), contexto.getClass()];
    const esPublico = this.reflector.getAllAndOverride<boolean>(CLAVE_PUBLICO, objetivos);
    const esPlataforma = this.reflector.getAllAndOverride<boolean>(
      CLAVE_RUTA_PLATAFORMA,
      objetivos,
    );
    const alguno = this.reflector.getAllAndOverride<Permiso[]>(CLAVE_PERMISOS, objetivos) ?? [];
    const todos =
      this.reflector.getAllAndOverride<Permiso[]>(CLAVE_PERMISOS_TODOS, objetivos) ?? [];
    if (esPublico || esPlataforma) {
      return true;
    }
    const soloSesion =
      this.reflector.getAllAndOverride<boolean>(CLAVE_SOLO_SESION, objetivos) ?? false;
    const usuario = contexto.switchToHttp().getRequest<SolicitudAutenticada>().usuario;
    if (!usuario) {
      throw new ForbiddenException(MENSAJE_SIN_PERMISO);
    }
    if (alguno.length === 0 && todos.length === 0) {
      if (soloSesion) {
        return true;
      }
      throw new ForbiddenException(MENSAJE_SIN_PERMISO);
    }
    const cumpleAlguno =
      alguno.length === 0 ||
      alguno.some(function (permiso) {
        return usuario.permisos.includes(permiso);
      });
    const cumpleTodos = todos.every(function (permiso) {
      return usuario.permisos.includes(permiso);
    });
    if (cumpleAlguno && cumpleTodos) {
      return true;
    }
    throw new ForbiddenException(MENSAJE_SIN_PERMISO);
  }
}
