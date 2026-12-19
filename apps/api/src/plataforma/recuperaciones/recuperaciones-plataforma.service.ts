import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  CASOS_POR_PAGINA_SOPORTE,
  RUTA_COMPLETAR_RECUPERACION,
  type DetalleRecuperacion,
  type EstadoRecuperacion,
  type PaginaRecuperaciones,
  type RecuperacionResumen,
  type ResultadoDecisionRecuperacion,
  type SolicitudAprobacionRecuperacion,
  type SolicitudRevisionRecuperacion,
} from '@almacenity/tipos';
import { MENSAJE_ENLACES_NO_DISPONIBLES } from '../../seguridad/cuentas/central-cuentas.service';
import { EnvioEnlacesService } from '../../seguridad/enlaces/envio-enlaces.service';
import {
  baseDeEnlaceCentral,
  MENSAJE_ENVIO_NO_DISPONIBLE,
} from '../../seguridad/enlaces/mensajes-enlaces';
import { OrigenCentralService } from '../../seguridad/sesiones/origen-central.service';
import { MENSAJE_PERMISO_PLATAFORMA } from '../autenticacion/mensajes-plataforma';
import type { SesionPlataformaActual } from '../autenticacion/solicitud-plataforma';
import { disponible } from '../disponibilidad';
import { conflicto, reautenticacionPendiente } from '../reclamos/respuestas-soporte';
import { hashDeIdentificadorSesion } from '../sesiones/sesiones-plataforma.service';
import {
  calcularHashToken,
  generarTokenVerificacion,
} from '../verificacion-correo/token-verificacion';
import {
  RecuperacionesPlataformaRepository,
  type AprobacionRegistrada,
  type DecisionRecuperacionRegistrada,
  type FilaRecuperacion,
} from './recuperaciones-plataforma.repository';

export const MENSAJE_RECUPERACION_INEXISTENTE = 'La solicitud de recuperación no existe.';
export const MENSAJE_RECUPERACION_CAMBIADA =
  'La solicitud cambió mientras la revisabas. Vuelve a consultarla antes de decidir.';
export const MENSAJE_RECUPERACION_IMPEDIDA =
  'No se puede aprobar en el estado actual. La cuenta no cambió.';
export const MENSAJE_RECUPERACION_MISMA_PERSONA =
  'La segunda aprobación la debe dar una persona distinta de quien revisó la solicitud.';
export const MENSAJE_RECUPERACION_DECISION_INVALIDA = 'Revisa la decisión y el motivo.';

function aResumen(fila: FilaRecuperacion): RecuperacionResumen {
  return {
    id: fila.id,
    empresa: fila.empresa,
    perfil: fila.perfil,
    estado: fila.estado,
    impedimento: fila.impedimento,
    demostradaEn: fila.demostradaEn.toISOString(),
  };
}

@Injectable()
export class RecuperacionesPlataformaService {
  private readonly registro = new Logger('RecuperacionesPlataforma');

  constructor(
    private readonly repositorio: RecuperacionesPlataformaRepository,
    private readonly envio: EnvioEnlacesService,
    private readonly origenes: OrigenCentralService,
  ) {}

  async listar(
    sesion: SesionPlataformaActual,
    estado: EstadoRecuperacion | null,
    pagina: number,
  ): Promise<PaginaRecuperaciones> {
    const repositorio = this.repositorio;
    const porPagina = CASOS_POR_PAGINA_SOPORTE;
    const filas = await disponible(function () {
      return repositorio.listar(
        hashDeIdentificadorSesion(sesion.identificador),
        estado,
        porPagina,
        (pagina - 1) * porPagina,
      );
    });
    return {
      recuperaciones: filas.map(aResumen),
      total: filas[0]?.total ?? 0,
      pagina,
      porPagina,
    };
  }

  async detalle(sesion: SesionPlataformaActual, id: number): Promise<DetalleRecuperacion> {
    const repositorio = this.repositorio;
    const fila = await disponible(function () {
      return repositorio.detalle(hashDeIdentificadorSesion(sesion.identificador), id);
    });
    if (!fila) {
      throw new NotFoundException(MENSAJE_RECUPERACION_INEXISTENTE);
    }
    return {
      ...aResumen(fila),
      solicitadaEn: fila.solicitadaEn.toISOString(),
      correoEnmascarado: fila.correoEnmascarado,
      contactoVerificadoEn: fila.contactoVerificadoEn.toISOString(),
      codigoGuardadoEn: fila.codigoGuardadoEn?.toISOString() ?? null,
      completadaEn: fila.completadaEn?.toISOString() ?? null,
      enlaceVenceEn: fila.enlaceVenceEn?.toISOString() ?? null,
      revision: fila.revision
        ? {
            decision: fila.revision,
            motivo: fila.motivoRevision as string,
            revisadaPor: fila.revisadaPor as string,
            revisadaEn: (fila.revisadaEn as Date).toISOString(),
            propia: fila.revisionPropia === true,
          }
        : null,
      aprobacion: fila.aprobacion
        ? {
            decision: fila.aprobacion,
            motivo: fila.motivoAprobacion as string,
            resueltaPor: fila.aprobacionPor as string,
            resueltaEn: (fila.aprobacionEn as Date).toISOString(),
          }
        : null,
    };
  }

  async revisar(
    sesion: SesionPlataformaActual,
    id: number,
    solicitud: SolicitudRevisionRecuperacion,
  ): Promise<ResultadoDecisionRecuperacion> {
    const repositorio = this.repositorio;
    const registrada = await disponible(function () {
      return repositorio.revisar(
        hashDeIdentificadorSesion(sesion.identificador),
        id,
        solicitud.decision,
        solicitud.motivo.normalize('NFC').trim(),
      );
    });
    return { id, estado: this.resolver(registrada), enlaceEnviado: null };
  }

  async aprobar(
    sesion: SesionPlataformaActual,
    id: number,
    solicitud: SolicitudAprobacionRecuperacion,
  ): Promise<ResultadoDecisionRecuperacion> {
    const repositorio = this.repositorio;
    const aprueba = solicitud.decision === 'aprobada';
    const origen = this.origenes.origen;
    if (aprueba) {
      if (!origen) {
        throw new ServiceUnavailableException(MENSAJE_ENLACES_NO_DISPONIBLES);
      }
      if (!this.envio.disponible()) {
        throw new ServiceUnavailableException(MENSAJE_ENVIO_NO_DISPONIBLE);
      }
      await this.envio.exigirSinPausa();
    }
    const token = generarTokenVerificacion();
    const registrada = await disponible(function () {
      return repositorio.aprobar(
        hashDeIdentificadorSesion(sesion.identificador),
        id,
        solicitud.decision,
        solicitud.motivo.normalize('NFC').trim(),
        aprueba ? calcularHashToken(token) : null,
      );
    });
    const estado = this.resolver(registrada);
    return {
      id,
      estado,
      enlaceEnviado:
        aprueba && origen
          ? await this.enviarEnlace(registrada as AprobacionRegistrada, origen.origen, token)
          : null,
    };
  }

  private async enviarEnlace(
    { codigoEmpresa, correoDestino, venceEn }: AprobacionRegistrada,
    origen: string,
    token: string,
  ): Promise<boolean> {
    try {
      await this.envio.enviar({
        proposito: 'recuperacion_cuenta',
        destinatario: correoDestino as string,
        base: baseDeEnlaceCentral(origen, RUTA_COMPLETAR_RECUPERACION, codigoEmpresa as string),
        token,
        venceEn: venceEn as Date,
      });
      return true;
    } catch {
      this.registro.warn('Se aprobó una recuperación, pero no se pudo enviar su enlace.');
      return false;
    }
  }

  private resolver(registrada: DecisionRecuperacionRegistrada | null): EstadoRecuperacion {
    switch (registrada?.resultado) {
      case 'registrada':
        return registrada.estado as EstadoRecuperacion;
      case 'reautenticacion':
        throw reautenticacionPendiente();
      case 'inexistente':
        throw new NotFoundException(MENSAJE_RECUPERACION_INEXISTENTE);
      case 'invalida':
        throw new BadRequestException(MENSAJE_RECUPERACION_DECISION_INVALIDA);
      case 'estado':
        throw conflicto(MENSAJE_RECUPERACION_CAMBIADA, null);
      case 'impedimento':
        throw conflicto(MENSAJE_RECUPERACION_IMPEDIDA, registrada.impedimento);
      case 'misma_persona':
        throw new ForbiddenException(MENSAJE_RECUPERACION_MISMA_PERSONA);
      default:
        throw new ForbiddenException(MENSAJE_PERMISO_PLATAFORMA);
    }
  }
}
