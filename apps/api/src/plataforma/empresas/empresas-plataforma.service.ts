import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  RUTA_ACTIVAR_CUENTA,
  type FiltroEmpresasPlataforma,
  type PlanPlataforma,
  type RespuestaSolicitudEnviada,
  type ResultadoSuscripcionEmpresa,
} from '@almacenity/tipos';
import { MENSAJE_ENLACES_NO_DISPONIBLES } from '../../seguridad/cuentas/central-cuentas.service';
import {
  MENSAJE_EMPRESA_SIN_CODIGO,
  MENSAJE_INVITACION_ADMINISTRADOR_SOLICITADA,
} from '../../seguridad/cuentas/mensajes-cuentas';
import { TareasCuentasService } from '../../seguridad/cuentas/tareas-cuentas';
import { EnvioEnlacesService } from '../../seguridad/enlaces/envio-enlaces.service';
import { LimitesEnlacesService } from '../../seguridad/enlaces/limites-enlaces.service';
import { baseDeEnlaceCentral } from '../../seguridad/enlaces/mensajes-enlaces';
import { normalizarCorreoCuenta } from '../../seguridad/enlaces/vigencias-enlaces';
import { OrigenCentralService } from '../../seguridad/sesiones/origen-central.service';
import { MENSAJE_PERMISO_PLATAFORMA } from '../autenticacion/mensajes-plataforma';
import type { SesionPlataformaActual } from '../autenticacion/solicitud-plataforma';
import { disponible } from '../disponibilidad';
import { hashDeIdentificadorSesion } from '../sesiones/sesiones-plataforma.service';
import {
  calcularHashToken,
  generarTokenVerificacion,
} from '../verificacion-correo/token-verificacion';
import { esCodigoEmpresaValido } from './codigo-empresa';
import {
  EmpresasPlataformaRepository,
  type EmpresaPlataforma,
  type EstadoOperativo,
} from './empresas-plataforma.repository';

const ENTERO_MAXIMO = 2_147_483_647;

export const MENSAJE_EMPRESA_PLATAFORMA_INEXISTENTE = 'La empresa no existe.';
export const MENSAJE_SUBDOMINIO_INVALIDO =
  'El subdominio debe ser una etiqueta DNS en minúsculas (letras, números y guiones, sin empezar ni terminar en guion) y no puede ser un nombre reservado.';
export const MENSAJE_SUBDOMINIO_OCUPADO = 'Ese subdominio ya lo usa otra empresa.';
export const MENSAJE_EMPRESA_INVALIDA =
  'Revisa los datos: el identificador y el subdominio deben ser etiquetas DNS en minúsculas no reservadas.';
export const MENSAJE_EMPRESA_OCUPADA = 'El identificador o el subdominio ya los usa otra empresa.';
export const MENSAJE_CODIGO_EMPRESA_INVALIDO =
  'El código de empresa debe tener de 3 a 40 caracteres en minúsculas (letras, números y guiones), empezar y terminar con letra o número y no ser un nombre reservado.';
export const MENSAJE_CODIGO_EMPRESA_OCUPADO = 'Ese código de empresa ya lo usa otra empresa.';
export const MENSAJE_CODIGO_EMPRESA_RETIRADO =
  'Ese código de empresa fue retirado y no se puede volver a usar.';
export const MENSAJE_CODIGO_EMPRESA_YA_ASIGNADO =
  'La empresa ya tiene código de empresa y no se puede cambiar.';
export const MENSAJE_EMPRESA_CON_DUENO = 'La empresa ya tiene dueño; no se puede invitar a otro.';
export const MENSAJE_INVITACION_INVALIDA_PLATAFORMA =
  'El nombre o el correo de la invitación no son válidos.';
export const MENSAJE_INTERNA_NO_SE_SUSPENDE = 'La empresa interna no se puede suspender.';
export const MENSAJE_VERSION_ESTADO =
  'El estado de la empresa cambió mientras tanto. Revisa el estado actual e intenta de nuevo.';
export const MENSAJE_TRANSICION_ESTADO_SUSPENDER = 'La empresa ya está suspendida.';
export const MENSAJE_TRANSICION_ESTADO_REACTIVAR = 'La empresa no está suspendida.';
export const MENSAJE_CLAVE_ESTADO_EN_USO =
  'La clave de idempotencia ya se usó con otra solicitud. Genera una nueva.';
export const MENSAJE_ESTADO_INVALIDO = 'Revisa el motivo, la versión y la clave de la solicitud.';

export const MENSAJE_EMPRESA_NO_FACTURABLE =
  'La empresa interna no es facturable y no lleva suscripción.';
export const MENSAJE_EMPRESA_CON_OTRO_PLAN =
  'La empresa ya tiene una suscripción con otro plan. El cambio de plan todavía no está disponible.';
export const MENSAJE_PLAN_INEXISTENTE = 'El plan no existe.';

export interface SolicitudCambioEstado {
  motivo: string;
  versionEsperada: number;
  claveIdempotencia: string;
}

export interface EstadoEmpresa {
  id: number;
  estadoOperativo: EstadoOperativo;
  versionEstado: number;
  repetido: boolean;
}

export interface DatosEmpresaNueva {
  nombre: string;
  identificador: string;
  subdominio?: string;
}

export interface EmpresaNueva {
  id: number;
  nombre: string;
  identificador: string;
  subdominio: string;
  codigoEmpresa: string | null;
}

export interface CodigoEmpresaAsignado {
  id: number;
  codigoEmpresa: string;
  asignado: boolean;
}

export interface DatosInvitacionDueno {
  nombre: string;
  correo: string;
}

export interface CambioSubdominio {
  id: number;
  subdominio: string;
  cambiado: boolean;
}

export function normalizarSubdominio(valor: string): string {
  return valor.normalize('NFC').trim().toLowerCase();
}

@Injectable()
export class EmpresasPlataformaService {
  constructor(
    private readonly repositorio: EmpresasPlataformaRepository,
    private readonly limites: LimitesEnlacesService,
    private readonly origenes: OrigenCentralService,
    private readonly envio: EnvioEnlacesService,
    private readonly tareas: TareasCuentasService,
  ) {}

  async crear(sesion: SesionPlataformaActual, datos: DatosEmpresaNueva): Promise<EmpresaNueva> {
    const nombre = datos.nombre.normalize('NFC').trim();
    const identificador = normalizarSubdominio(datos.identificador);
    const subdominio = normalizarSubdominio(datos.subdominio ?? datos.identificador);
    const repositorio = this.repositorio;
    const creada = await disponible(function () {
      return repositorio.crear(
        hashDeIdentificadorSesion(sesion.identificador),
        nombre,
        identificador,
        subdominio,
      );
    });
    switch (creada?.resultado) {
      case 'creada': {
        const id = creada.empresaId as number;
        const registrada = await disponible(function () {
          return repositorio.buscar(id);
        });
        return {
          id,
          nombre,
          identificador,
          subdominio,
          codigoEmpresa: registrada?.codigoEmpresa ?? null,
        };
      }
      case 'invalida':
        throw new BadRequestException(MENSAJE_EMPRESA_INVALIDA);
      case 'ocupada':
        throw new ConflictException(MENSAJE_EMPRESA_OCUPADA);
      default:
        throw new ForbiddenException(MENSAJE_PERMISO_PLATAFORMA);
    }
  }

  async cambiarEstado(
    sesion: SesionPlataformaActual,
    empresaId: number,
    nuevo: EstadoOperativo,
    solicitud: SolicitudCambioEstado,
  ): Promise<EstadoEmpresa> {
    const repositorio = this.repositorio;
    if (nuevo === 'suspendida') {
      const empresa = await disponible(function () {
        return repositorio.buscar(empresaId);
      });
      if (!empresa) {
        throw new NotFoundException(MENSAJE_EMPRESA_PLATAFORMA_INEXISTENTE);
      }
      if (empresa.interna) {
        throw new ConflictException(MENSAJE_INTERNA_NO_SE_SUSPENDE);
      }
    }
    const cambio = await disponible(function () {
      return repositorio.cambiarEstado(hashDeIdentificadorSesion(sesion.identificador), empresaId, {
        nuevo,
        motivo: solicitud.motivo.normalize('NFC').trim(),
        versionEsperada: solicitud.versionEsperada,
        clave: solicitud.claveIdempotencia,
      });
    });
    switch (cambio?.resultado) {
      case 'cambiado':
      case 'repetido':
        return {
          id: empresaId,
          estadoOperativo: cambio.estado as EstadoOperativo,
          versionEstado: cambio.version as number,
          repetido: cambio.resultado === 'repetido',
        };
      case 'version':
        throw new ConflictException({
          statusCode: 409,
          message: MENSAJE_VERSION_ESTADO,
          error: 'Conflict',
          estadoOperativo: cambio.estado,
          versionEstado: cambio.version,
        });
      case 'transicion':
        throw new ConflictException(
          nuevo === 'suspendida'
            ? MENSAJE_TRANSICION_ESTADO_SUSPENDER
            : MENSAJE_TRANSICION_ESTADO_REACTIVAR,
        );
      case 'clave_en_uso':
        throw new ConflictException(MENSAJE_CLAVE_ESTADO_EN_USO);
      case 'interna':
        throw new ConflictException(MENSAJE_INTERNA_NO_SE_SUSPENDE);
      case 'invalido':
        throw new BadRequestException(MENSAJE_ESTADO_INVALIDO);
      case 'inexistente':
        throw new NotFoundException(MENSAJE_EMPRESA_PLATAFORMA_INEXISTENTE);
      default:
        throw new ForbiddenException(MENSAJE_PERMISO_PLATAFORMA);
    }
  }

  async invitarDueno(
    sesion: SesionPlataformaActual,
    empresaId: number,
    datos: DatosInvitacionDueno,
    ip: string,
  ): Promise<RespuestaSolicitudEnviada> {
    const origen = this.origenes.origen;
    if (!origen) {
      throw new ServiceUnavailableException(MENSAJE_ENLACES_NO_DISPONIBLES);
    }
    await this.envio.exigirSinPausa();
    const correo = normalizarCorreoCuenta(datos.correo);
    await this.limites.registrarEmision({
      proposito: 'invitacion_primer_administrador',
      ip,
      empresaId,
      correo,
    });
    const token = generarTokenVerificacion();
    const repositorio = this.repositorio;
    const envio = this.envio;
    const emitida = await disponible(function () {
      return repositorio.invitarPrimerAdministrador(
        hashDeIdentificadorSesion(sesion.identificador),
        empresaId,
        datos.nombre.normalize('NFC').trim(),
        correo,
        calcularHashToken(token),
      );
    });
    switch (emitida?.resultado) {
      case 'emitida':
        this.tareas.lanzar('invitación del primer Administrador solicitada', function () {
          return envio.enviar({
            proposito: 'invitacion_primer_administrador',
            destinatario: emitida.correoDestino as string,
            base: baseDeEnlaceCentral(
              origen.origen,
              RUTA_ACTIVAR_CUENTA,
              emitida.codigoEmpresa as string,
            ),
            token,
            venceEn: emitida.venceEn as Date,
          });
        });
        return { mensaje: MENSAJE_INVITACION_ADMINISTRADOR_SOLICITADA };
      case 'correo_en_uso':
        return { mensaje: MENSAJE_INVITACION_ADMINISTRADOR_SOLICITADA };
      case 'inexistente':
        throw new NotFoundException(MENSAJE_EMPRESA_PLATAFORMA_INEXISTENTE);
      case 'con_dueno':
        throw new ConflictException(MENSAJE_EMPRESA_CON_DUENO);
      case 'sin_codigo':
        throw new ConflictException(MENSAJE_EMPRESA_SIN_CODIGO);
      case 'invalida':
        throw new BadRequestException(MENSAJE_INVITACION_INVALIDA_PLATAFORMA);
      default:
        throw new ForbiddenException(MENSAJE_PERMISO_PLATAFORMA);
    }
  }

  listar(filtro: FiltroEmpresasPlataforma): Promise<EmpresaPlataforma[]> {
    const repositorio = this.repositorio;
    const nombre = (filtro.nombre ?? '').normalize('NFC').trim();
    return disponible(function () {
      return repositorio.listar(nombre, filtro.estado ?? null, filtro.suscripcion ?? null);
    });
  }

  async obtener(empresaId: number): Promise<EmpresaPlataforma> {
    const repositorio = this.repositorio;
    const empresa =
      empresaId > ENTERO_MAXIMO
        ? null
        : await disponible(function () {
            return repositorio.buscar(empresaId);
          });
    if (!empresa) {
      throw new NotFoundException(MENSAJE_EMPRESA_PLATAFORMA_INEXISTENTE);
    }
    return empresa;
  }

  listarPlanes(): Promise<PlanPlataforma[]> {
    const repositorio = this.repositorio;
    return disponible(function () {
      return repositorio.listarPlanes();
    });
  }

  async registrarSuscripcion(
    sesion: SesionPlataformaActual,
    empresaId: number,
    planId: number,
  ): Promise<ResultadoSuscripcionEmpresa> {
    if (empresaId > ENTERO_MAXIMO) {
      throw new NotFoundException(MENSAJE_EMPRESA_PLATAFORMA_INEXISTENTE);
    }
    const repositorio = this.repositorio;
    const resultado = await disponible(function () {
      return repositorio.registrarSuscripcion(
        hashDeIdentificadorSesion(sesion.identificador),
        empresaId,
        planId,
      );
    });
    switch (resultado) {
      case 'registrada':
      case 'sin_cambios':
        return { id: empresaId, planId, registrada: resultado === 'registrada' };
      case 'con_otro_plan':
        throw new ConflictException(MENSAJE_EMPRESA_CON_OTRO_PLAN);
      case 'interna':
        throw new ConflictException(MENSAJE_EMPRESA_NO_FACTURABLE);
      case 'plan_inexistente':
        throw new BadRequestException(MENSAJE_PLAN_INEXISTENTE);
      case 'inexistente':
        throw new NotFoundException(MENSAJE_EMPRESA_PLATAFORMA_INEXISTENTE);
      default:
        throw new ForbiddenException(MENSAJE_PERMISO_PLATAFORMA);
    }
  }

  async cambiarSubdominio(
    sesion: SesionPlataformaActual,
    empresaId: number,
    valor: string,
  ): Promise<CambioSubdominio> {
    const subdominio = normalizarSubdominio(valor);
    const repositorio = this.repositorio;
    const resultado = await disponible(function () {
      return repositorio.cambiarSubdominio(
        hashDeIdentificadorSesion(sesion.identificador),
        empresaId,
        subdominio,
      );
    });
    switch (resultado) {
      case 'cambiado':
      case 'sin_cambios':
        return { id: empresaId, subdominio, cambiado: resultado === 'cambiado' };
      case 'inexistente':
        throw new NotFoundException(MENSAJE_EMPRESA_PLATAFORMA_INEXISTENTE);
      case 'invalido':
        throw new BadRequestException(MENSAJE_SUBDOMINIO_INVALIDO);
      case 'ocupado':
        throw new ConflictException(MENSAJE_SUBDOMINIO_OCUPADO);
      default:
        throw new ForbiddenException(MENSAJE_PERMISO_PLATAFORMA);
    }
  }

  async asignarCodigo(
    sesion: SesionPlataformaActual,
    empresaId: number,
    codigo: string,
  ): Promise<CodigoEmpresaAsignado> {
    if (!esCodigoEmpresaValido(codigo)) {
      throw new BadRequestException(MENSAJE_CODIGO_EMPRESA_INVALIDO);
    }
    const repositorio = this.repositorio;
    const resultado = await disponible(function () {
      return repositorio.asignarCodigo(
        hashDeIdentificadorSesion(sesion.identificador),
        empresaId,
        codigo,
      );
    });
    switch (resultado) {
      case 'asignado':
      case 'sin_cambios':
        return { id: empresaId, codigoEmpresa: codigo, asignado: resultado === 'asignado' };
      case 'inexistente':
        throw new NotFoundException(MENSAJE_EMPRESA_PLATAFORMA_INEXISTENTE);
      case 'invalido':
        throw new BadRequestException(MENSAJE_CODIGO_EMPRESA_INVALIDO);
      case 'ocupado':
        throw new ConflictException(MENSAJE_CODIGO_EMPRESA_OCUPADO);
      case 'retirado':
        throw new ConflictException(MENSAJE_CODIGO_EMPRESA_RETIRADO);
      case 'ya_asignado':
        throw new ConflictException(MENSAJE_CODIGO_EMPRESA_YA_ASIGNADO);
      default:
        throw new ForbiddenException(MENSAJE_PERMISO_PLATAFORMA);
    }
  }
}
