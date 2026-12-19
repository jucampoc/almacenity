import {
  CanActivate,
  ExecutionContext,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AutenticadorSesionCuenta } from '../../seguridad/sesiones/autenticador-sesion-cuenta.service';
import { CABECERA_EMPRESA } from '../../seguridad/sesiones/reglas-sesiones';
import { SeguridadService } from '../../seguridad/seguridad.service';
import { EmpresaPublicaService, SIN_SUBDOMINIO } from '../empresa-publica/empresa-publica.service';
import { fijarSesionEnContexto } from '../contexto/contexto-peticion';
import { CLAVE_RUTA_PLATAFORMA, esRutaDePlataforma } from '../decoradores/plataforma.decorator';
import { MENSAJE_RECURSO_INEXISTENTE } from '../filtros/filtro-excepciones';
import { CLAVE_CIERRE_CON_EMPRESA_SUSPENDIDA } from '../decoradores/cierre-con-empresa-suspendida.decorator';
import { CLAVE_PUBLICO } from '../decoradores/publico.decorator';
import { CLAVE_SESION_CUENTA } from '../decoradores/sesion-cuenta.decorator';
import { MENSAJE_SESION_INVALIDA } from '../mensajes';
import {
  excepcionEmpresaSuspendida,
  permitidoConEmpresaSuspendida,
} from '../suspension/empresa-suspendida';
import type { SolicitudAutenticada } from '../tipos/solicitud-autenticada';

@Injectable()
export class AutenticacionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly seguridad: SeguridadService,
    private readonly empresas: EmpresaPublicaService,
    private readonly sesionesCuenta: AutenticadorSesionCuenta,
  ) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const objetivos = [contexto.getHandler(), contexto.getClass()];
    const esPublico = this.reflector.getAllAndOverride<boolean>(CLAVE_PUBLICO, objetivos);
    const esPlataforma = this.reflector.getAllAndOverride<boolean>(
      CLAVE_RUTA_PLATAFORMA,
      objetivos,
    );
    if (esPublico || esPlataforma) {
      return true;
    }
    const solicitud = contexto.switchToHttp().getRequest<SolicitudAutenticada>();
    if (esRutaDePlataforma(solicitud.path)) {
      throw new NotFoundException(MENSAJE_RECURSO_INEXISTENTE);
    }
    if (
      this.reflector.getAllAndOverride<boolean>(CLAVE_SESION_CUENTA, objetivos) ||
      solicitud.headers[CABECERA_EMPRESA] !== undefined
    ) {
      const { usuario, sesion } = await this.sesionesCuenta.autenticar(
        solicitud,
        this.reflector.get<boolean>(CLAVE_CIERRE_CON_EMPRESA_SUSPENDIDA, contexto.getHandler()) ===
          true,
      );
      fijarSesionEnContexto(usuario.sub, usuario.empresaId);
      solicitud.usuario = usuario;
      solicitud.sesionCuenta = sesion;
      return true;
    }
    const [tipo, token] = (solicitud.headers.authorization ?? '').split(' ');
    if (tipo !== 'Bearer' || !token) {
      throw new UnauthorizedException(MENSAJE_SESION_INVALIDA);
    }
    const vigente = await this.seguridad.validarSesion(token);
    if (!vigente) {
      throw new UnauthorizedException(MENSAJE_SESION_INVALIDA);
    }
    const empresaDelHost = await this.empresas.empresaDelHostPrivado(solicitud.hostname);
    const sinSubdominio = empresaDelHost === SIN_SUBDOMINIO;
    if (
      (!sinSubdominio && empresaDelHost !== vigente.empresaId) ||
      (sinSubdominio && (await this.empresas.exigeSubdominioPrivado()))
    ) {
      throw new UnauthorizedException(MENSAJE_SESION_INVALIDA);
    }
    if (
      vigente.empresaSuspendida &&
      !permitidoConEmpresaSuspendida(vigente.clase, solicitud.method)
    ) {
      throw excepcionEmpresaSuspendida();
    }
    fijarSesionEnContexto(vigente.sub, vigente.empresaId);
    solicitud.usuario = vigente;
    return true;
  }
}
