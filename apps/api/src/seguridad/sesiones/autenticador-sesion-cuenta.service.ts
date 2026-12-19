import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { requiereMfa } from '@almacenity/tipos';
import { MENSAJE_RECURSO_INEXISTENTE } from '../../comun/filtros/filtro-excepciones';
import { MENSAJE_SESION_INVALIDA } from '../../comun/mensajes';
import {
  excepcionEmpresaSuspendida,
  permitidoConEmpresaSuspendida,
  puedeEntrarConEmpresaSuspendida,
} from '../../comun/suspension/empresa-suspendida';
import type {
  SesionDeCuenta,
  SolicitudAutenticada,
  UsuarioAutenticado,
} from '../../comun/tipos/solicitud-autenticada';
import { leerCookie } from '../../plataforma/autenticacion/cookie-sesion';
import { MENSAJE_SESION_SIN_ACEPTACIONES } from '../cuentas/mensajes-cuentas';
import { SeguridadService } from '../seguridad.service';
import { MENSAJE_ORIGEN_NO_PERMITIDO } from './mensajes-sesiones';
import { OrigenCentralService } from './origen-central.service';
import {
  CABECERA_EMPRESA,
  leerCodigoDeCabecera,
  nombreCookieSesionCuenta,
} from './reglas-sesiones';
import { SesionesCuentaService } from './sesiones-cuenta.service';

const METODOS_SEGUROS = new Set(['GET', 'HEAD']);

export interface SesionCuentaAutenticada {
  usuario: UsuarioAutenticado;
  sesion: SesionDeCuenta;
}

function sesionInvalida(): UnauthorizedException {
  return new UnauthorizedException(MENSAJE_SESION_INVALIDA);
}

@Injectable()
export class AutenticadorSesionCuenta {
  constructor(
    private readonly origenes: OrigenCentralService,
    private readonly sesiones: SesionesCuentaService,
    private readonly seguridad: SeguridadService,
  ) {}

  async autenticar(
    solicitud: SolicitudAutenticada,
    cierraSuSesion = false,
  ): Promise<SesionCuentaAutenticada> {
    const origen = this.origenes.origen;
    if (!origen || !this.origenes.esHostCentral(solicitud.hostname)) {
      throw new NotFoundException(MENSAJE_RECURSO_INEXISTENTE);
    }
    if (
      !METODOS_SEGUROS.has(solicitud.method) &&
      !this.origenes.esOrigenPermitido(solicitud.headers.origin)
    ) {
      throw new ForbiddenException(MENSAJE_ORIGEN_NO_PERMITIDO);
    }
    const codigo = leerCodigoDeCabecera(solicitud.headers[CABECERA_EMPRESA]);
    if (!codigo) {
      throw sesionInvalida();
    }
    const identificador = leerCookie(
      solicitud.headers.cookie,
      nombreCookieSesionCuenta(codigo, origen.seguro),
    );
    if (!identificador) {
      throw sesionInvalida();
    }
    const empresaId = await this.sesiones.empresaDelCodigo(codigo);
    if (empresaId === null) {
      throw sesionInvalida();
    }
    const validada = await this.sesiones.validar(empresaId, identificador);
    if (!validada) {
      throw sesionInvalida();
    }
    if (!validada.aceptacionesVigentes) {
      throw new UnauthorizedException(MENSAJE_SESION_SIN_ACEPTACIONES);
    }
    const usuario = await this.seguridad.obtenerUsuarioVigente(validada.usuarioId, empresaId);
    if (!usuario || usuario.empresaId !== empresaId || usuario.sub !== validada.usuarioId) {
      throw sesionInvalida();
    }
    if (requiereMfa(usuario.clase, usuario.permisos) && !validada.mfaVerificado) {
      throw sesionInvalida();
    }
    if (
      usuario.empresaSuspendida &&
      !permitidoConEmpresaSuspendida(usuario.clase, solicitud.method) &&
      !(cierraSuSesion && puedeEntrarConEmpresaSuspendida(usuario.clase))
    ) {
      throw excepcionEmpresaSuspendida();
    }
    return {
      usuario,
      sesion: {
        id: validada.id,
        empresaId,
        usuarioId: validada.usuarioId,
        codigoEmpresa: codigo,
        seguro: origen.seguro,
        venceEn: validada.venceEn,
      },
    };
  }
}
