import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  CLAVE_ANTES_DE_MFA,
  CLAVE_RUTA_PLATAFORMA,
  CLAVE_SIN_SESION_PLATAFORMA,
  esRutaDePlataforma,
} from '../../comun/decoradores/plataforma.decorator';
import { MENSAJE_RECURSO_INEXISTENTE } from '../../comun/filtros/filtro-excepciones';
import { AutenticacionPlataformaService } from './autenticacion-plataforma.service';
import { leerCookie, nombreCookieSesion } from './cookie-sesion';
import {
  CODIGO_MFA_PENDIENTE,
  MENSAJE_MFA_PENDIENTE,
  MENSAJE_ORIGEN_NO_PERMITIDO,
  MENSAJE_SESION_PLATAFORMA_INVALIDA,
} from './mensajes-plataforma';
import { OrigenPlataformaService } from './origen-plataforma.service';
import type { SolicitudPlataforma } from './solicitud-plataforma';

const METODOS_SEGUROS = new Set(['GET', 'HEAD']);

export function rutaInexistente(): NotFoundException {
  return new NotFoundException(MENSAJE_RECURSO_INEXISTENTE);
}

@Injectable()
export class PlataformaGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly origenes: OrigenPlataformaService,
    private readonly autenticacion: AutenticacionPlataformaService,
  ) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const objetivos = [contexto.getHandler(), contexto.getClass()];
    const solicitud = contexto.switchToHttp().getRequest<SolicitudPlataforma>();
    const marcada = this.reflector.getAllAndOverride<boolean>(CLAVE_RUTA_PLATAFORMA, objetivos);
    if (!marcada) {
      if (esRutaDePlataforma(solicitud.path)) {
        throw rutaInexistente();
      }
      return true;
    }
    if (!esRutaDePlataforma(solicitud.path) || !this.origenes.esHostReservado(solicitud.hostname)) {
      throw rutaInexistente();
    }
    if (
      !METODOS_SEGUROS.has(solicitud.method) &&
      !this.origenes.esOrigenPermitido(solicitud.headers.origin)
    ) {
      throw new ForbiddenException(MENSAJE_ORIGEN_NO_PERMITIDO);
    }
    if (this.reflector.getAllAndOverride<boolean>(CLAVE_SIN_SESION_PLATAFORMA, objetivos)) {
      return true;
    }
    const origen = this.origenes.origen;
    const identificador = origen
      ? leerCookie(solicitud.headers.cookie, nombreCookieSesion(origen))
      : null;
    const sesion = await this.autenticacion.validarSesion(identificador);
    if (!sesion) {
      throw new UnauthorizedException(MENSAJE_SESION_PLATAFORMA_INVALIDA);
    }
    solicitud.sesionPlataforma = sesion;
    if (
      !sesion.mfaCompletado &&
      !this.reflector.getAllAndOverride<boolean>(CLAVE_ANTES_DE_MFA, objetivos)
    ) {
      throw new ForbiddenException({
        statusCode: 403,
        message: MENSAJE_MFA_PENDIENTE,
        error: 'Forbidden',
        codigo: CODIGO_MFA_PENDIENTE,
      });
    }
    return true;
  }
}
