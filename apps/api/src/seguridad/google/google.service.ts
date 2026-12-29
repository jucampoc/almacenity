import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  requiereMfa,
  RUTA_RETORNO_GOOGLE_WEB,
  type DisponibilidadGoogle,
  type EstadoVinculoGoogle,
  type InicioGoogle,
  type ResultadoEntradaCentral,
  type SolicitudCompletarEntradaGoogle,
  type SolicitudEntradaGoogle,
  type SolicitudVinculoGoogle,
} from '@almacenity/tipos';
import { MENSAJE_RECURSO_INEXISTENTE } from '../../comun/filtros/filtro-excepciones';
import { MENSAJE_SESION_INVALIDA } from '../../comun/mensajes';
import type { SesionDeCuenta } from '../../comun/tipos/solicitud-autenticada';
import { leerCookie } from '../../plataforma/autenticacion/cookie-sesion';
import { avisarDirecciones } from '../correos-recuperacion/avisar-direcciones';
import { direccionesDeAviso } from '../correos-recuperacion/correos-recuperacion.repository';
import { AceptacionesAccesoService } from '../cuentas/aceptaciones-acceso.service';
import { CentralCuentasService, type ContextoCentral } from '../cuentas/central-cuentas.service';
import { ReautenticacionCuentaService } from '../cuentas/reautenticacion-cuenta.service';
import { TareasCuentasService } from '../cuentas/tareas-cuentas';
import { EnvioEnlacesService } from '../enlaces/envio-enlaces.service';
import { normalizarCodigoEmpresa } from '../entrada/entrada-central.service';
import {
  LimitesCuentasService,
  type IntentoCuenta,
} from '../limites-cuentas/limites-cuentas.service';
import type { SesionMfaActual } from '../mfa/gestion-mfa.service';
import { IngresosMfaService } from '../mfa/ingresos-mfa.service';
import { SeguridadService } from '../seguridad.service';
import { OrigenCentralService } from '../sesiones/origen-central.service';
import { cookieDeSesionCuenta, nombreCookieSesionCuenta } from '../sesiones/reglas-sesiones';
import { SesionesCuentaService } from '../sesiones/sesiones-cuenta.service';
import { generarTokenIngreso, hashSha256 } from '../mfa/reglas-mfa';
import { AutenticacionPlataformaService } from '../../plataforma/autenticacion/autenticacion-plataforma.service';
import {
  cookieDeSesion as cookieDeSesionPlataforma,
  nombreCookieSesion as nombreCookieSesionPlataforma,
  leerCookie as leerCookiePlataforma,
} from '../../plataforma/autenticacion/cookie-sesion';
import { OrigenPlataformaService } from '../../plataforma/autenticacion/origen-plataforma.service';
import {
  GoogleRepository,
  type DatosNuevoIntento,
  type IntentoDelNavegador,
} from './google.repository';
import { ProveedorGoogleService } from './proveedor-google.service';
import {
  cookieDeIntento,
  generarSecretosIntento,
  generarSecretosRegistroGoogle,
  hashDeEstado,
  leerNavegador,
  MENSAJE_DESVINCULO_GOOGLE_INVALIDO,
  MENSAJE_ENTRADA_GOOGLE_INVALIDA,
  MENSAJE_GOOGLE_SIN_VINCULO,
  MENSAJE_VINCULO_GOOGLE_EXISTENTE,
  MENSAJE_VINCULO_GOOGLE_INVALIDO,
  MENSAJE_VINCULO_GOOGLE_SESION,
  MENSAJE_VINCULO_GOOGLE_SIN_FACTOR,
  nombreCookieGoogle,
  referenciaDeIntento,
} from './reglas-google';

export interface InicioRealizado {
  respuesta: InicioGoogle;
  cookie: string;
}

export interface RetornoGoogle {
  hostname: string;
  consulta: string;
  cookies: string | undefined;
}

export interface RetornoGoogleResuelto {
  destino: string;
  cookie?: string | string[];
}

const RUTA_REGISTRO_GOOGLE_WEB = '/registro-google';

export interface EntradaGoogleRealizada {
  respuesta: ResultadoEntradaCentral;
  cookies: string[];
}

function entradaInvalida(): UnauthorizedException {
  return new UnauthorizedException(MENSAJE_ENTRADA_GOOGLE_INVALIDA);
}

function sesionRechazada(error: unknown): null {
  if (error instanceof UnauthorizedException) {
    return null;
  }
  throw error;
}

function vinculoInvalido(): BadRequestException {
  return new BadRequestException(MENSAJE_VINCULO_GOOGLE_INVALIDO);
}

@Injectable()
export class GoogleService {
  constructor(
    private readonly proveedor: ProveedorGoogleService,
    private readonly repositorio: GoogleRepository,
    private readonly central: CentralCuentasService,
    private readonly origenes: OrigenCentralService,
    private readonly limites: LimitesCuentasService,
    private readonly aceptaciones: AceptacionesAccesoService,
    private readonly seguridad: SeguridadService,
    private readonly sesiones: SesionesCuentaService,
    private readonly ingresosMfa: IngresosMfaService,
    private readonly reautenticacion: ReautenticacionCuentaService,
    private readonly envio: EnvioEnlacesService,
    private readonly tareas: TareasCuentasService,
    private readonly configuracion: ConfigService,
    private readonly autenticacionPlataforma: AutenticacionPlataformaService,
    private readonly origenesPlataforma: OrigenPlataformaService,
  ) {}

  private exigirHost(hostname: string): { origen: string; seguro: boolean } {
    const origen = this.origenes.origen;
    if (!origen || !this.origenes.esHostCentral(hostname)) {
      throw new NotFoundException(MENSAJE_RECURSO_INEXISTENTE);
    }
    return origen;
  }

  private exigirSesion({ sesionCuenta }: SesionMfaActual): SesionDeCuenta {
    if (!sesionCuenta) {
      throw new ForbiddenException(MENSAJE_VINCULO_GOOGLE_SESION);
    }
    return sesionCuenta;
  }

  private intentoDe(
    referencia: string,
    cookies: string | undefined,
    seguro: boolean,
  ): IntentoDelNavegador | null {
    const navegador = leerNavegador(leerCookie(cookies, nombreCookieGoogle(referencia, seguro)));
    return navegador
      ? navegador.empresaId === null
        ? null
        : { empresaId: navegador.empresaId, navegadorHash: navegador.hash, referencia }
      : null;
  }

  private async empezar(
    datos: Pick<DatosNuevoIntento, 'empresaId' | 'proposito' | 'cuenta'>,
    seguro: boolean,
  ): Promise<InicioRealizado> {
    const secretos = generarSecretosIntento(datos.empresaId);
    const url = await this.proveedor.urlDeAutorizacion(secretos);
    const estadoHash = hashSha256(secretos.estado);
    await this.repositorio.crearIntento({
      ...datos,
      estadoHash,
      navegadorHash: hashSha256(secretos.navegador),
    });
    const intento = referenciaDeIntento(estadoHash);
    return {
      respuesta: { url, intento },
      cookie: cookieDeIntento(intento, seguro, secretos.navegador),
    };
  }

  disponibilidad(hostname: string): DisponibilidadGoogle {
    this.exigirHost(hostname);
    return { disponible: this.proveedor.disponible() };
  }

  async iniciarEntrada(
    solicitud: SolicitudEntradaGoogle,
    contexto: ContextoCentral,
  ): Promise<InicioRealizado> {
    const seguro = this.central.exigir(contexto);
    this.proveedor.exigir();
    this.aceptaciones.exigirTextos();
    const intento: IntentoCuenta = {
      operacion: 'inicio_sesion',
      ip: contexto.ip,
      empresa: normalizarCodigoEmpresa(solicitud.codigoEmpresa),
      correo: null,
    };
    await this.limites.exigir(intento);
    const empresa = await this.central.empresa(solicitud.codigoEmpresa);
    if (!empresa) {
      await this.limites.registrarFallo(intento);
      throw entradaInvalida();
    }
    return this.empezar({ empresaId: empresa.id, proposito: 'entrada' }, seguro);
  }

  async iniciarRegistro(contexto: ContextoCentral): Promise<InicioRealizado> {
    const seguro = this.central.exigir(contexto);
    this.proveedor.exigir();
    await this.limites.exigir({
      operacion: 'inicio_sesion',
      ip: contexto.ip,
      empresa: 'registro_google',
      correo: null,
    });
    const secretos = generarSecretosRegistroGoogle();
    const url = await this.proveedor.urlDeAutorizacion(secretos);
    const estadoHash = hashSha256(secretos.estado);
    const referencia = referenciaDeIntento(estadoHash);
    return {
      respuesta: { url, intento: referencia },
      cookie: cookieDeIntento(referencia, seguro, secretos.navegador),
    };
  }

  async recibir(retorno: RetornoGoogle): Promise<RetornoGoogleResuelto> {
    const { origen, seguro } = this.exigirHost(retorno.hostname);
    const destino = `${origen}${RUTA_RETORNO_GOOGLE_WEB}`;
    const parametros = new URLSearchParams(retorno.consulta);
    const estado = parametros.get('state');
    const estadoHash = hashDeEstado(estado);
    if (!this.proveedor.disponible() || !estado || !estadoHash) {
      return { destino };
    }
    const navegador = leerNavegador(
      leerCookie(retorno.cookies, nombreCookieGoogle(referenciaDeIntento(estadoHash), seguro)),
    );
    if (!navegador) {
      return { destino };
    }
    if (navegador.registro) {
      const cookieCerrada = cookieDeIntento(referenciaDeIntento(estadoHash), seguro, '');
      if (parametros.has('error')) {
        return { destino: `${origen}/iniciar-sesion`, cookie: cookieCerrada };
      }
      const identidad = await this.proveedor.identidadDe(parametros, {
        estado,
        navegador: navegador.secreto,
      });
      if (!identidad) {
        return { destino: `${origen}/iniciar-sesion`, cookie: cookieCerrada };
      }
      const empresas = await this.repositorio.empresasVinculadas(identidad.sujeto);
      if (empresas.length === 0) {
        const correoDesarrollador = this.configuracion
          .get<string>('OPERADOR_DESARROLLADOR_GOOGLE_CORREO')
          ?.trim()
          .toLowerCase();
        if (
          identidad.correoVerificado &&
          identidad.correo &&
          identidad.correo.trim().toLowerCase() === correoDesarrollador &&
          correoDesarrollador
        ) {
          const origenPlataforma = this.origenesPlataforma.exigir();
          const anterior = leerCookiePlataforma(
            retorno.cookies,
            nombreCookieSesionPlataforma(origenPlataforma),
          );
          const sesion = await this.autenticacionPlataforma
            .iniciarSesionGoogle(identidad.correo, anterior)
            .catch(sesionRechazada);
          if (!sesion) {
            return {
              destino: `${origen}/iniciar-sesion?google=rechazado`,
              cookie: cookieCerrada,
            };
          }
          return {
            destino: `${origen}/iniciar-sesion?operador=google`,
            cookie: [
              cookieCerrada,
              cookieDeSesionPlataforma(origenPlataforma, sesion.identificador, sesion.venceEn),
            ],
          };
        }
        return { destino: `${origen}${RUTA_REGISTRO_GOOGLE_WEB}`, cookie: cookieCerrada };
      }
      if (empresas.length > 1) {
        return { destino: `${origen}/iniciar-sesion?google=empresa`, cookie: cookieCerrada };
      }
      const empresa = empresas[0];
      if (!empresa) {
        return { destino: `${origen}/iniciar-sesion`, cookie: cookieCerrada };
      }
      if (!empresa.codigoEmpresa) {
        return { destino: `${origen}/iniciar-sesion?google=empresa`, cookie: cookieCerrada };
      }
      const navegadorNuevo = generarTokenIngreso(empresa.empresaId);
      const navegadorHash = hashSha256(navegadorNuevo);
      await this.repositorio.crearIntento({
        empresaId: empresa.empresaId,
        proposito: 'entrada',
        estadoHash,
        navegadorHash,
      });
      const intentoId = await this.repositorio.recibir(
        empresa.empresaId,
        estadoHash,
        navegadorHash,
      );
      if (intentoId === null) {
        return { destino: `${origen}/iniciar-sesion`, cookie: cookieCerrada };
      }
      await this.repositorio.guardarSujeto(empresa.empresaId, intentoId, identidad.sujeto);
      return {
        destino: `${destino}?empresa=${encodeURIComponent(empresa.codigoEmpresa)}`,
        cookie: cookieDeIntento(referenciaDeIntento(estadoHash), seguro, navegadorNuevo),
      };
    }
    if (navegador.empresaId === null) {
      return { destino };
    }
    const { empresaId } = navegador;
    const intentoId = await this.repositorio.recibir(empresaId, estadoHash, navegador.hash);
    if (intentoId === null || parametros.has('error')) {
      return { destino };
    }
    const identidad = await this.proveedor.identidadDe(parametros, {
      estado,
      navegador: navegador.secreto,
    });
    if (identidad) {
      await this.repositorio.guardarSujeto(empresaId, intentoId, identidad.sujeto);
    }
    return { destino };
  }

  async completarEntrada(
    solicitud: SolicitudCompletarEntradaGoogle,
    contexto: ContextoCentral,
  ): Promise<EntradaGoogleRealizada> {
    const seguro = this.central.exigir(contexto);
    this.proveedor.exigir();
    this.aceptaciones.exigirTextos();
    const codigoEmpresa = normalizarCodigoEmpresa(solicitud.codigoEmpresa);
    const limite: IntentoCuenta = {
      operacion: 'inicio_sesion',
      ip: contexto.ip,
      empresa: codigoEmpresa,
      correo: null,
    };
    await this.limites.exigir(limite);
    const intento = this.intentoDe(solicitud.intento, contexto.cookies, seguro);
    const empresa = intento ? await this.central.empresa(codigoEmpresa) : null;
    const codigoSesion = empresa?.codigoEmpresa ?? codigoEmpresa;
    const cuenta =
      intento && empresa?.id === intento.empresaId
        ? await this.repositorio.cuentaDelIntento(intento)
        : null;
    const vigente =
      intento && cuenta
        ? await this.seguridad.obtenerUsuarioVigente(cuenta.id, intento.empresaId)
        : null;
    if (!intento || !cuenta || !vigente) {
      if (intento) {
        await this.repositorio.descartar(intento);
      }
      await this.limites.registrarFallo(limite);
      throw entradaInvalida();
    }
    await this.limites.exigir({ ...limite, correo: cuenta.correo });
    const datos = { empresaId: intento.empresaId, usuarioId: cuenta.id };
    const { repositorio, sesiones, ingresosMfa } = this;
    const conMfa = requiereMfa(vigente.clase, vigente.permisos);
    const cierre = cookieDeIntento(solicitud.intento, seguro, '');
    const realizada = await repositorio.enEmpresa(
      datos.empresaId,
      async function (tx): Promise<EntradaGoogleRealizada | null> {
        if (
          !(await repositorio.bloquearCuentaVigente(tx, datos.empresaId, datos.usuarioId)) ||
          !(await repositorio.consumirEntrada(tx, intento, datos.usuarioId))
        ) {
          return null;
        }
        if (conMfa) {
          const mfa = await ingresosMfa.crear({ ...datos, metodo: 'central' }, tx);
          return mfa && { respuesta: { codigoEmpresa: codigoSesion, mfa }, cookies: [cierre] };
        }
        await sesiones.cerrarPorIdentificador(
          datos.empresaId,
          leerCookie(contexto.cookies, nombreCookieSesionCuenta(codigoSesion, seguro)),
          tx,
        );
        const creada = await sesiones.crear(
          { ...datos, agente: contexto.agente, aceptaciones: solicitud.aceptaciones },
          tx,
        );
        return (
          creada && {
            respuesta: { codigoEmpresa: codigoSesion, venceEn: creada.venceEn.toISOString() },
            cookies: [
              cookieDeSesionCuenta(codigoSesion, seguro, creada.identificador, creada.venceEn),
              cierre,
            ],
          }
        );
      },
    );
    if (!realizada) {
      throw entradaInvalida();
    }
    return realizada;
  }

  async estado(actual: SesionMfaActual): Promise<EstadoVinculoGoogle> {
    const { empresaId, usuarioId } = this.exigirSesion(actual);
    const vinculadaEn = await this.repositorio.vinculadaEn(empresaId, usuarioId);
    return {
      disponible: this.proveedor.disponible(),
      vinculadaEn: vinculadaEn?.toISOString() ?? null,
      factores: await this.reautenticacion.factores(actual),
    };
  }

  private async confirmarTitular(
    actual: SesionMfaActual,
    { usuarioId, empresaId }: SesionDeCuenta,
    solicitud: SolicitudVinculoGoogle,
  ): Promise<number> {
    if (solicitud.reautenticacion?.tipo === 'recuperacion') {
      throw new BadRequestException(MENSAJE_VINCULO_GOOGLE_SIN_FACTOR);
    }
    const vigente = await this.seguridad.obtenerUsuarioVigente(usuarioId, empresaId);
    if (!vigente?.versionCredencial) {
      throw new UnauthorizedException(MENSAJE_SESION_INVALIDA);
    }
    const { conFactor } = await this.reautenticacion.verificar(actual, solicitud);
    if (requiereMfa(vigente.clase, vigente.permisos) && !conFactor) {
      throw new ForbiddenException(MENSAJE_VINCULO_GOOGLE_SIN_FACTOR);
    }
    return vigente.versionCredencial;
  }

  async iniciarVinculo(
    actual: SesionMfaActual,
    solicitud: SolicitudVinculoGoogle,
  ): Promise<InicioRealizado> {
    const sesion = this.exigirSesion(actual);
    const { empresaId, usuarioId, seguro } = sesion;
    this.proveedor.exigir();
    const version = await this.confirmarTitular(actual, sesion, solicitud);
    if (await this.repositorio.vinculadaEn(empresaId, usuarioId)) {
      throw new ConflictException(MENSAJE_VINCULO_GOOGLE_EXISTENTE);
    }
    return this.empezar(
      {
        empresaId,
        proposito: 'vinculo',
        cuenta: { usuarioId, version },
      },
      seguro,
    );
  }

  async completarVinculo(actual: SesionMfaActual, referencia: string): Promise<string[]> {
    const { empresaId, usuarioId, codigoEmpresa, seguro } = this.exigirSesion(actual);
    this.proveedor.exigir();
    const { cookies, agente } = actual.peticion;
    const intento = this.intentoDe(referencia, cookies, seguro);
    if (!intento || intento.empresaId !== empresaId) {
      throw vinculoInvalido();
    }
    const { repositorio, sesiones } = this;
    const conMfa = requiereMfa(actual.usuario.clase, actual.usuario.permisos);
    const vinculada = await repositorio.enEmpresa(empresaId, async function (tx) {
      const cuenta = await repositorio.bloquearCuentaVigente(tx, empresaId, usuarioId);
      const sujeto = cuenta
        ? await repositorio.consumirVinculo(tx, intento, usuarioId, cuenta.version)
        : null;
      if (!sujeto || !(await repositorio.vincular(tx, empresaId, usuarioId, sujeto))) {
        return null;
      }
      const avisados = await direccionesDeAviso(tx, { empresaId, usuarioId });
      await sesiones.revocarCuenta(empresaId, usuarioId, tx);
      const creada = await sesiones.crear({ empresaId, usuarioId, agente, mfa: conMfa }, tx);
      return creada && { creada, avisados };
    });
    if (!vinculada) {
      throw vinculoInvalido();
    }
    avisarDirecciones(this.tareas, this.envio, 'google_vinculado', vinculada.avisados);
    const { creada } = vinculada;
    return [
      cookieDeSesionCuenta(codigoEmpresa, seguro, creada.identificador, creada.venceEn),
      cookieDeIntento(referencia, seguro, ''),
    ];
  }

  async desvincular(actual: SesionMfaActual, solicitud: SolicitudVinculoGoogle): Promise<string> {
    const sesion = this.exigirSesion(actual);
    const { empresaId, usuarioId, codigoEmpresa, seguro } = sesion;
    const version = await this.confirmarTitular(actual, sesion, solicitud);
    if (!(await this.repositorio.vinculadaEn(empresaId, usuarioId))) {
      throw new ConflictException(MENSAJE_GOOGLE_SIN_VINCULO);
    }
    const { repositorio, sesiones } = this;
    const { agente } = actual.peticion;
    const conMfa = requiereMfa(actual.usuario.clase, actual.usuario.permisos);
    const quitada = await repositorio.enEmpresa(empresaId, async function (tx) {
      const cuenta = await repositorio.bloquearCuentaVigente(tx, empresaId, usuarioId);
      if (
        cuenta?.version !== version ||
        !(await repositorio.desvincular(tx, empresaId, usuarioId))
      ) {
        return null;
      }
      const avisados = await direccionesDeAviso(tx, { empresaId, usuarioId });
      await sesiones.revocarCuenta(empresaId, usuarioId, tx);
      const creada = await sesiones.crear({ empresaId, usuarioId, agente, mfa: conMfa }, tx);
      return creada && { creada, avisados };
    });
    if (!quitada) {
      throw new ConflictException(MENSAJE_DESVINCULO_GOOGLE_INVALIDO);
    }
    avisarDirecciones(this.tareas, this.envio, 'google_desvinculado', quitada.avisados);
    const { creada } = quitada;
    return cookieDeSesionCuenta(codigoEmpresa, seguro, creada.identificador, creada.venceEn);
  }
}
