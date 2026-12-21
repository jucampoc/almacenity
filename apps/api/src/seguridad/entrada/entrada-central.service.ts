import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type { ResultadoEntradaCentral, SolicitudEntradaCentral } from '@almacenity/tipos';
import { requiereMfa } from '@almacenity/tipos';
import { MENSAJE_RECURSO_INEXISTENTE } from '../../comun/filtros/filtro-excepciones';
import {
  empresaAdmiteEntrada,
  esEmpresaSuspendida,
  excepcionEmpresaSuspendida,
  puedeEntrarConEmpresaSuspendida,
  suspensionImpideEntrada,
} from '../../comun/suspension/empresa-suspendida';
import { leerCookie } from '../../plataforma/autenticacion/cookie-sesion';
import {
  hashearContrasenaCuenta,
  verificarContrasenaCuenta,
} from '../contrasenas/contrasena-cuenta';
import { normalizarCorreoCuenta } from '../enlaces/vigencias-enlaces';
import {
  LimitesCuentasService,
  type IntentoCuenta,
} from '../limites-cuentas/limites-cuentas.service';
import { MENSAJE_ORIGEN_NO_PERMITIDO } from '../sesiones/mensajes-sesiones';
import { OrigenCentralService } from '../sesiones/origen-central.service';
import {
  cookieDeSesionCuenta,
  leerCodigoDeCabecera,
  nombreCookieSesionCuenta,
} from '../sesiones/reglas-sesiones';
import { SesionesCuentaService } from '../sesiones/sesiones-cuenta.service';
import { SeguridadService } from '../seguridad.service';
import { IngresosMfaService } from '../mfa/ingresos-mfa.service';
import { AceptacionesAccesoService } from '../cuentas/aceptaciones-acceso.service';
import { ActivacionService } from '../cuentas/activacion.service';
import { EntradaCentralRepository } from './entrada-central.repository';

export const MENSAJE_ENTRADA_INVALIDA =
  'No se pudo iniciar sesión con esos datos. Revisa el código de empresa, el correo y la contraseña.';

export interface ContextoEntrada {
  hostname: string;
  origen: unknown;
  ip: string;
  agente: unknown;
  cookies: string | undefined;
}

export interface EntradaRealizada {
  respuesta: ResultadoEntradaCentral;
  cookie: string | null;
}

export function normalizarCodigoEmpresa(codigo: string): string {
  return codigo.trim().toLowerCase();
}

function entradaInvalida(): UnauthorizedException {
  return new UnauthorizedException(MENSAJE_ENTRADA_INVALIDA);
}

@Injectable()
export class EntradaCentralService {
  constructor(
    private readonly origenes: OrigenCentralService,
    private readonly limites: LimitesCuentasService,
    private readonly sesiones: SesionesCuentaService,
    private readonly repositorio: EntradaCentralRepository,
    private readonly seguridad: SeguridadService,
    private readonly ingresosMfa: IngresosMfaService,
    private readonly activacion: ActivacionService,
    private readonly aceptaciones: AceptacionesAccesoService,
  ) {}

  private exigirOrigenCentral(contexto: ContextoEntrada): boolean {
    const origen = this.origenes.origen;
    if (!origen || !this.origenes.esHostCentral(contexto.hostname)) {
      throw new NotFoundException(MENSAJE_RECURSO_INEXISTENTE);
    }
    if (!this.origenes.esOrigenPermitido(contexto.origen)) {
      throw new ForbiddenException(MENSAJE_ORIGEN_NO_PERMITIDO);
    }
    return origen.seguro;
  }

  async iniciar(
    solicitud: SolicitudEntradaCentral,
    contexto: ContextoEntrada,
  ): Promise<EntradaRealizada> {
    const seguro = this.exigirOrigenCentral(contexto);
    this.aceptaciones.exigirTextos();
    const codigo = normalizarCodigoEmpresa(solicitud.codigoEmpresa);
    const correo = normalizarCorreoCuenta(solicitud.correo);
    const intento: IntentoCuenta = {
      operacion: 'inicio_sesion',
      ip: contexto.ip,
      empresa: codigo,
      correo,
    };
    await this.limites.exigir(intento);
    const codigoValido = leerCodigoDeCabecera(codigo);
    const empresa = codigoValido ? await this.repositorio.buscarEmpresa(codigoValido) : null;
    const cuenta = empresa ? await this.repositorio.buscarCuenta(empresa.id, correo) : null;
    const verificacion = await verificarContrasenaCuenta(
      solicitud.contrasena,
      cuenta?.contrasenaHash ?? null,
    );
    const impedidaPorSuspension =
      empresa !== null && cuenta !== null && suspensionImpideEntrada(empresa, cuenta.clase);
    if (
      !codigoValido ||
      !empresa ||
      !cuenta ||
      !(impedidaPorSuspension || empresaAdmiteEntrada(empresa, cuenta.clase)) ||
      (cuenta.pendiente && esEmpresaSuspendida(empresa) && !impedidaPorSuspension) ||
      !(cuenta.activo || cuenta.pendiente) ||
      !cuenta.verificado ||
      !verificacion.valida
    ) {
      await this.limites.registrarFallo(intento);
      throw entradaInvalida();
    }
    if (impedidaPorSuspension) {
      throw excepcionEmpresaSuspendida();
    }
    await this.limites.registrarExito(intento);
    const contrasena = {
      hashVerificado: cuenta.contrasenaHash as string,
      hashNuevo: verificacion.requiereRehash
        ? await hashearContrasenaCuenta(solicitud.contrasena)
        : null,
    };
    let conMfa: boolean;
    if (cuenta.pendiente) {
      const resuelta = await this.activacion.resolverPendiente(empresa.id, cuenta.id);
      if (!resuelta.requiereMfa && !resuelta.activada) {
        throw entradaInvalida();
      }
      conMfa = resuelta.requiereMfa;
    } else {
      const vigente = await this.seguridad.obtenerUsuarioVigente(cuenta.id, empresa.id);
      if (!vigente) {
        throw entradaInvalida();
      }
      if (vigente.empresaSuspendida && !puedeEntrarConEmpresaSuspendida(vigente.clase)) {
        throw excepcionEmpresaSuspendida();
      }
      conMfa = requiereMfa(vigente.clase, vigente.permisos);
    }
    if (conMfa) {
      const ingreso = await this.ingresosMfa.crear({
        empresaId: empresa.id,
        usuarioId: cuenta.id,
        metodo: 'central',
        verificacion: contrasena,
      });
      if (!ingreso) {
        throw entradaInvalida();
      }
      return { respuesta: { codigoEmpresa: codigoValido, mfa: ingreso }, cookie: null };
    }
    await this.aceptaciones.exigir(
      { empresaId: empresa.id, usuarioId: cuenta.id },
      solicitud.aceptaciones,
    );
    await this.sesiones.cerrarPorIdentificador(
      empresa.id,
      leerCookie(contexto.cookies, nombreCookieSesionCuenta(codigoValido, seguro)),
    );
    const creada = await this.sesiones.crear({
      empresaId: empresa.id,
      usuarioId: cuenta.id,
      agente: contexto.agente,
      verificacion: contrasena,
      aceptaciones: solicitud.aceptaciones,
    });
    if (!creada) {
      throw entradaInvalida();
    }
    return {
      respuesta: { codigoEmpresa: codigoValido, venceEn: creada.venceEn.toISOString() },
      cookie: cookieDeSesionCuenta(codigoValido, seguro, creada.identificador, creada.venceEn),
    };
  }
}
