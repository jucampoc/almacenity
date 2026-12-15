import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CASOS_POR_PAGINA_SOPORTE,
  CODIGO_REAUTENTICACION_PENDIENTE,
  type AvisoVinculo,
  type DetalleCasoReclamo,
  type EstadoCasoReclamo,
  type PaginaCasosReclamo,
  type PaginaRechazosTelefono,
  type ResultadoCasoReclamo,
  type RevisionCasoReclamo,
  type SolicitudAprobacionReclamo,
  type SolicitudRevisionReclamo,
} from '@almacenity/tipos';
import { MENSAJE_PERMISO_PLATAFORMA } from '../autenticacion/mensajes-plataforma';
import type { SesionPlataformaActual } from '../autenticacion/solicitud-plataforma';
import { disponible } from '../disponibilidad';
import { hashDeIdentificadorSesion } from '../sesiones/sesiones-plataforma.service';
import {
  ReclamosPlataformaRepository,
  type DecisionRegistrada,
  type FilaAviso,
  type FilaRevision,
} from './reclamos-plataforma.repository';

export const MENSAJE_REAUTENTICACION_PENDIENTE =
  'Confirma que eres tú con tu segundo factor antes de decidir.';
export const MENSAJE_CASO_INEXISTENTE = 'El caso no existe.';
export const MENSAJE_CASO_CAMBIADO =
  'El caso cambió mientras lo revisabas. Vuelve a consultarlo antes de decidir.';
export const MENSAJE_MISMA_PERSONA =
  'La segunda aprobación la debe dar una persona distinta de quien tomó la primera decisión.';
export const MENSAJE_DECISION_INVALIDA = 'Revisa la decisión y el motivo.';
export const MENSAJE_VINCULO_IMPEDIDO =
  'No se puede vincular en el estado actual. Los perfiles siguen separados.';

function texto(fecha: Date): string {
  return fecha.toISOString();
}

function aRevision(fila: FilaRevision): RevisionCasoReclamo {
  return {
    id: fila.id,
    decision: fila.decision,
    motivo: fila.motivo,
    evidencia:
      fila.evidenciaTipo && fila.evidenciaEn
        ? { tipo: fila.evidenciaTipo, demostradaEn: texto(fila.evidenciaEn) }
        : null,
    requiereSegundaAprobacion: fila.requiereSegundaAprobacion,
    revisadaPor: fila.revisadaPor,
    revisadaEn: texto(fila.revisadaEn),
    aprobacion: fila.aprobacion
      ? {
          decision: fila.aprobacion,
          motivo: fila.motivoAprobacion as string,
          resueltaPor: fila.aprobacionPor as string,
          resueltaEn: texto(fila.aprobacionEn as Date),
        }
      : null,
  };
}

export function aAviso(fila: FilaAviso): AvisoVinculo {
  return { ...fila, resueltoEn: fila.resueltoEn ? texto(fila.resueltoEn) : null };
}

export function conflicto(mensaje: string, impedimento: string | null): ConflictException {
  return new ConflictException({
    statusCode: 409,
    message: mensaje,
    error: 'Conflict',
    impedimento,
  });
}

export function reautenticacionPendiente(): ForbiddenException {
  return new ForbiddenException({
    statusCode: 403,
    message: MENSAJE_REAUTENTICACION_PENDIENTE,
    error: 'Forbidden',
    codigo: CODIGO_REAUTENTICACION_PENDIENTE,
  });
}

@Injectable()
export class ReclamosPlataformaService {
  constructor(private readonly repositorio: ReclamosPlataformaRepository) {}

  async listar(
    sesion: SesionPlataformaActual,
    estado: EstadoCasoReclamo | null,
    pagina: number,
  ): Promise<PaginaCasosReclamo> {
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
      casos: filas.map(function (fila) {
        return {
          id: fila.id,
          empresa: fila.empresa,
          via: fila.via,
          motivo: fila.motivo,
          estado: fila.estado,
          conEvidencia: fila.conEvidencia,
          creadoEn: texto(fila.creadoEn),
        };
      }),
      total: filas[0]?.total ?? 0,
      pagina,
      porPagina,
    };
  }

  async detalle(sesion: SesionPlataformaActual, id: number): Promise<DetalleCasoReclamo> {
    const repositorio = this.repositorio;
    const hash = hashDeIdentificadorSesion(sesion.identificador);
    const caso = await disponible(function () {
      return repositorio.detalle(hash, id);
    });
    if (!caso) {
      throw new NotFoundException(MENSAJE_CASO_INEXISTENTE);
    }
    const revisiones = await disponible(function () {
      return repositorio.historial(hash, id);
    });
    const cambios = await disponible(function () {
      return repositorio.cambiosContacto(hash, id);
    });
    const avisos = await disponible(function () {
      return repositorio.avisos(hash, id);
    });
    return {
      id: caso.id,
      empresa: caso.empresa,
      via: caso.via,
      motivo: caso.motivo,
      estado: caso.estado,
      creadoEn: texto(caso.creadoEn),
      correoEnmascarado: caso.correoEnmascarado,
      evidencia:
        caso.evidenciaId && caso.evidenciaTipo && caso.evidenciaEn
          ? {
              id: caso.evidenciaId,
              tipo: caso.evidenciaTipo,
              demostradaEn: texto(caso.evidenciaEn),
            }
          : null,
      contactoVigente: caso.contactoVigente,
      perfilDeOtraCuenta: caso.perfilDeOtraCuenta,
      cuentaConPerfil: caso.cuentaConPerfil,
      perfilConPedidos: caso.perfilConPedidos,
      impedimento: caso.impedimento,
      revisionPorAprobar:
        caso.revisionId === null
          ? null
          : { id: caso.revisionId, propia: caso.revisionPropia === true },
      revisiones: revisiones.map(aRevision),
      cambiosContacto: cambios.map(function (cambio) {
        return {
          id: cambio.id,
          autor: cambio.autor,
          anterior: cambio.anterior,
          nuevo: cambio.nuevo,
          duranteReclamo: cambio.duranteReclamo,
          cambiadoEn: texto(cambio.cambiadoEn),
        };
      }),
      avisos: avisos.map(aAviso),
    };
  }

  async revisar(
    sesion: SesionPlataformaActual,
    id: number,
    solicitud: SolicitudRevisionReclamo,
  ): Promise<ResultadoCasoReclamo> {
    const repositorio = this.repositorio;
    return this.resolver(
      id,
      await disponible(function () {
        return repositorio.revisar(
          hashDeIdentificadorSesion(sesion.identificador),
          id,
          solicitud.decision,
          solicitud.motivo.normalize('NFC').trim(),
          solicitud.evidenciaId,
        );
      }),
    );
  }

  async aprobar(
    sesion: SesionPlataformaActual,
    id: number,
    solicitud: SolicitudAprobacionReclamo,
  ): Promise<ResultadoCasoReclamo> {
    const repositorio = this.repositorio;
    return this.resolver(
      id,
      await disponible(function () {
        return repositorio.aprobar(
          hashDeIdentificadorSesion(sesion.identificador),
          id,
          solicitud.revisionId,
          solicitud.decision,
          solicitud.motivo.normalize('NFC').trim(),
        );
      }),
    );
  }

  private resolver(id: number, registrada: DecisionRegistrada | null): ResultadoCasoReclamo {
    switch (registrada?.resultado) {
      case 'registrada':
        return { id, estado: registrada.estado as EstadoCasoReclamo };
      case 'reautenticacion':
        throw reautenticacionPendiente();
      case 'inexistente':
        throw new NotFoundException(MENSAJE_CASO_INEXISTENTE);
      case 'invalida':
        throw new BadRequestException(MENSAJE_DECISION_INVALIDA);
      case 'estado':
      case 'evidencia':
        throw conflicto(MENSAJE_CASO_CAMBIADO, null);
      case 'impedimento':
        throw conflicto(MENSAJE_VINCULO_IMPEDIDO, registrada.impedimento);
      case 'misma_persona':
        throw new ForbiddenException(MENSAJE_MISMA_PERSONA);
      default:
        throw new ForbiddenException(MENSAJE_PERMISO_PLATAFORMA);
    }
  }

  async rechazos(
    sesion: SesionPlataformaActual,
    empresaId: number,
    pagina: number,
  ): Promise<PaginaRechazosTelefono> {
    const repositorio = this.repositorio;
    const porPagina = CASOS_POR_PAGINA_SOPORTE;
    const filas = await disponible(function () {
      return repositorio.rechazos(
        hashDeIdentificadorSesion(sesion.identificador),
        empresaId,
        porPagina,
        (pagina - 1) * porPagina,
      );
    });
    return {
      rechazos: filas.map(function (fila) {
        return {
          id: fila.id,
          huella: fila.huella,
          versionClave: fila.versionClave,
          operacion: fila.operacion,
          creadoEn: texto(fila.creadoEn),
        };
      }),
      total: filas[0]?.total ?? 0,
      pagina,
      porPagina,
    };
  }
}
