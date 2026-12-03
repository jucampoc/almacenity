import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  MENSAJE_PERMISO_PLATAFORMA,
  MENSAJE_PLATAFORMA_NO_DISPONIBLE,
} from '../autenticacion/mensajes-plataforma';
import type { SesionPlataformaActual } from '../autenticacion/solicitud-plataforma';
import { disponible } from '../disponibilidad';
import { CANAL_INVITACIONES, type CanalInvitaciones } from '../invitaciones/canal-invitaciones';
import { LimitesInvitacionesService } from '../limites/limites-invitaciones.service';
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
export const MENSAJE_INVITACION_INVALIDA_PLATAFORMA = 'El teléfono de la invitación no es válido.';
export const MENSAJE_ALTA_NO_DISPONIBLE =
  'El alta de empresas no está disponible: falta el canal de envío de invitaciones.';
export const RUTA_ACEPTAR_INVITACION = '/invitacion';
export const MENSAJE_INTERNA_NO_SE_SUSPENDE = 'La empresa interna no se puede suspender.';
export const MENSAJE_VERSION_ESTADO =
  'El estado de la empresa cambió mientras tanto. Revisa el estado actual e intenta de nuevo.';
export const MENSAJE_TRANSICION_ESTADO_SUSPENDER = 'La empresa ya está suspendida.';
export const MENSAJE_TRANSICION_ESTADO_REACTIVAR = 'La empresa no está suspendida.';
export const MENSAJE_CLAVE_ESTADO_EN_USO =
  'La clave de idempotencia ya se usó con otra solicitud. Genera una nueva.';
export const MENSAJE_ESTADO_INVALIDO = 'Revisa el motivo, la versión y la clave de la solicitud.';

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

export interface InvitacionDuenoEmitida {
  empresaId: number;
  venceEn: Date;
}

export interface CambioSubdominio {
  id: number;
  subdominio: string;
  cambiado: boolean;
}

export function normalizarSubdominio(valor: string): string {
  return valor.normalize('NFC').trim().toLowerCase();
}

export function enlaceDeInvitacion(
  origenPlataforma: string,
  dominioPublico: string,
  subdominio: string,
  token: string,
): string {
  const origen = new URL(origenPlataforma);
  const dominio = dominioPublico.trim().toLowerCase() || 'localhost';
  const puerto = origen.port ? `:${origen.port}` : '';
  return `${origen.protocol}//${subdominio}.${dominio}${puerto}${RUTA_ACEPTAR_INVITACION}#${token}`;
}

@Injectable()
export class EmpresasPlataformaService {
  constructor(
    private readonly repositorio: EmpresasPlataformaRepository,
    private readonly limites: LimitesInvitacionesService,
    private readonly configuracion: ConfigService,
    @Optional()
    @Inject(CANAL_INVITACIONES)
    private readonly canal: CanalInvitaciones | null,
  ) {}

  private exigirCanal(): CanalInvitaciones {
    if (!this.canal) {
      throw new ServiceUnavailableException(MENSAJE_ALTA_NO_DISPONIBLE);
    }
    return this.canal;
  }

  async crear(sesion: SesionPlataformaActual, datos: DatosEmpresaNueva): Promise<EmpresaNueva> {
    this.exigirCanal();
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
    telefono: string,
    ip: string,
  ): Promise<InvitacionDuenoEmitida> {
    const canal = this.exigirCanal();
    await this.limites.registrarEmision({ ip, empresaId, telefono });
    const token = generarTokenVerificacion();
    const repositorio = this.repositorio;
    const emitida = await disponible(function () {
      return repositorio.emitirInvitacion(
        hashDeIdentificadorSesion(sesion.identificador),
        empresaId,
        telefono,
        calcularHashToken(token),
      );
    });
    switch (emitida?.resultado) {
      case 'emitida': {
        const enlace = enlaceDeInvitacion(
          this.configuracion.getOrThrow<string>('PLATAFORMA_ORIGEN'),
          this.configuracion.get<string>('DOMINIO_PUBLICO') ?? '',
          emitida.subdominio as string,
          token,
        );
        try {
          await canal.enviar(telefono, enlace);
        } catch {
          throw new ServiceUnavailableException(MENSAJE_PLATAFORMA_NO_DISPONIBLE);
        }
        return { empresaId, venceEn: emitida.venceEn as Date };
      }
      case 'inexistente':
        throw new NotFoundException(MENSAJE_EMPRESA_PLATAFORMA_INEXISTENTE);
      case 'con_dueno':
        throw new ConflictException(MENSAJE_EMPRESA_CON_DUENO);
      case 'invalida':
        throw new BadRequestException(MENSAJE_INVITACION_INVALIDA_PLATAFORMA);
      default:
        throw new ForbiddenException(MENSAJE_PERMISO_PLATAFORMA);
    }
  }

  listar(): Promise<EmpresaPlataforma[]> {
    const repositorio = this.repositorio;
    return disponible(function () {
      return repositorio.listar();
    });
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
