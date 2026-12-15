import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CASOS_POR_PAGINA_SOPORTE,
  type CorreccionVinculo,
  type DetalleCorreccionVinculo,
  type EstadoCorreccionVinculo,
  type EstadoSolicitudSeparacion,
  type OperacionCorreccionVinculo,
  type PaginaCorreccionesVinculo,
  type PaginaSolicitudesSeparacion,
  type ResultadoCorreccionVinculo,
  type SolicitudAprobacionCorreccion,
  type SolicitudRevincularPerfil,
  type SolicitudSepararVinculo,
  type SolicitudSeparacionSoporte,
} from '@almacenity/tipos';
import { MENSAJE_PERMISO_PLATAFORMA } from '../autenticacion/mensajes-plataforma';
import type { SesionPlataformaActual } from '../autenticacion/solicitud-plataforma';
import { AvisosPlataformaService } from '../avisos-vinculo/avisos-plataforma.service';
import { disponible } from '../disponibilidad';
import {
  MENSAJE_CASO_CAMBIADO,
  MENSAJE_CASO_INEXISTENTE,
  MENSAJE_DECISION_INVALIDA,
  MENSAJE_MISMA_PERSONA,
} from '../reclamos/reclamos-plataforma.service';
import { conflicto, reautenticacionPendiente } from '../reclamos/respuestas-soporte';
import { hashDeIdentificadorSesion } from '../sesiones/sesiones-plataforma.service';
import {
  CorreccionesVinculoRepository,
  type CorreccionRegistrada,
  type FilaCorreccion,
  type FilaSolicitud,
} from './correcciones-vinculo.repository';

export const MENSAJE_CORRECCION_INEXISTENTE = 'La corrección no existe.';
export const MENSAJE_SOLICITUD_INEXISTENTE = 'La solicitud no existe.';
export const MENSAJE_CORRECCION_IMPEDIDA =
  'No se puede hacer esta operación en el estado actual. Nada cambió.';

export interface FiltroListaCorrecciones {
  estado?: EstadoCorreccionVinculo;
  reclamoId?: number;
  solicitudId?: number;
  operacion?: OperacionCorreccionVinculo;
  pagina?: number;
}

export interface FiltroListaSolicitudes {
  estado?: EstadoSolicitudSeparacion;
  pagina?: number;
}

function aSolicitud(fila: FilaSolicitud): SolicitudSeparacionSoporte {
  return {
    id: fila.id,
    empresa: fila.empresa,
    estado: fila.estado,
    solicitadaEn: fila.solicitadaEn.toISOString(),
    reautenticadaEn: fila.reautenticadaEn.toISOString(),
    confirmadaEn: fila.confirmadaEn?.toISOString() ?? null,
    retiradaEn: fila.retiradaEn?.toISOString() ?? null,
    conFactor: fila.conFactor,
    conPedidos: fila.conPedidos,
    impedimento: fila.impedimento,
  };
}

function aCorreccion(fila: FilaCorreccion): CorreccionVinculo {
  return {
    id: fila.id,
    operacion: fila.operacion,
    reclamoId: fila.reclamoId,
    solicitudId: fila.solicitudId,
    empresa: fila.empresa,
    estado: fila.estado,
    motivo: fila.motivo,
    evidencia:
      fila.evidenciaTipo && fila.evidenciaEn
        ? { tipo: fila.evidenciaTipo, demostradaEn: fila.evidenciaEn.toISOString() }
        : null,
    confirmacion:
      fila.solicitadaEn && fila.reautenticadaEn && fila.confirmadaEn
        ? {
            solicitadaEn: fila.solicitadaEn.toISOString(),
            reautenticadaEn: fila.reautenticadaEn.toISOString(),
            confirmadaEn: fila.confirmadaEn.toISOString(),
          }
        : null,
    requiereSegundaAprobacion: fila.requiereSegundaAprobacion,
    propuestaPor: fila.propuestaPor,
    propuestaEn: fila.propuestaEn.toISOString(),
    propia: fila.propia,
    impedimento: fila.impedimento,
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

@Injectable()
export class CorreccionesVinculoService {
  constructor(
    private readonly repositorio: CorreccionesVinculoRepository,
    private readonly avisos: AvisosPlataformaService,
  ) {}

  async listar(
    sesion: SesionPlataformaActual,
    filtro: FiltroListaCorrecciones,
  ): Promise<PaginaCorreccionesVinculo> {
    const repositorio = this.repositorio;
    const porPagina = CASOS_POR_PAGINA_SOPORTE;
    const pagina = filtro.pagina ?? 1;
    const filas = await disponible(function () {
      return repositorio.listar(hashDeIdentificadorSesion(sesion.identificador), {
        estado: filtro.estado,
        reclamoId: filtro.reclamoId,
        solicitudId: filtro.solicitudId,
        operacion: filtro.operacion,
        limite: porPagina,
        salto: (pagina - 1) * porPagina,
      });
    });
    return {
      correcciones: filas.map(aCorreccion),
      total: filas[0]?.total ?? 0,
      pagina,
      porPagina,
    };
  }

  async detalle(sesion: SesionPlataformaActual, id: number): Promise<DetalleCorreccionVinculo> {
    const repositorio = this.repositorio;
    const hash = hashDeIdentificadorSesion(sesion.identificador);
    const filas = await disponible(function () {
      return repositorio.listar(hash, {
        id,
        limite: 1,
        salto: 0,
      });
    });
    if (filas.length === 0) {
      throw new NotFoundException(MENSAJE_CORRECCION_INEXISTENTE);
    }
    const avisos = await this.avisos.listar(hash, { correccionId: id });
    return {
      ...aCorreccion(filas[0]),
      ...avisos,
    };
  }

  async solicitudes(
    sesion: SesionPlataformaActual,
    filtro: FiltroListaSolicitudes,
  ): Promise<PaginaSolicitudesSeparacion> {
    const repositorio = this.repositorio;
    const porPagina = CASOS_POR_PAGINA_SOPORTE;
    const pagina = filtro.pagina ?? 1;
    const filas = await disponible(function () {
      return repositorio.solicitudes(hashDeIdentificadorSesion(sesion.identificador), {
        estado: filtro.estado,
        limite: porPagina,
        salto: (pagina - 1) * porPagina,
      });
    });
    return {
      solicitudes: filas.map(aSolicitud),
      total: filas[0]?.total ?? 0,
      pagina,
      porPagina,
    };
  }

  async solicitud(sesion: SesionPlataformaActual, id: number): Promise<SolicitudSeparacionSoporte> {
    const repositorio = this.repositorio;
    const filas = await disponible(function () {
      return repositorio.solicitudes(hashDeIdentificadorSesion(sesion.identificador), {
        id,
        limite: 1,
        salto: 0,
      });
    });
    if (filas.length === 0) {
      throw new NotFoundException(MENSAJE_SOLICITUD_INEXISTENTE);
    }
    return aSolicitud(filas[0]);
  }

  async separar(
    sesion: SesionPlataformaActual,
    solicitud: SolicitudSepararVinculo,
  ): Promise<ResultadoCorreccionVinculo> {
    const repositorio = this.repositorio;
    return this.resolver(
      MENSAJE_SOLICITUD_INEXISTENTE,
      await disponible(function () {
        return repositorio.separar(
          hashDeIdentificadorSesion(sesion.identificador),
          solicitud.solicitudId,
          solicitud.motivo.normalize('NFC').trim(),
        );
      }),
    );
  }

  async revincular(
    sesion: SesionPlataformaActual,
    solicitud: SolicitudRevincularPerfil,
  ): Promise<ResultadoCorreccionVinculo> {
    const repositorio = this.repositorio;
    return this.resolver(
      MENSAJE_CASO_INEXISTENTE,
      await disponible(function () {
        return repositorio.revincular(
          hashDeIdentificadorSesion(sesion.identificador),
          solicitud.reclamoId,
          solicitud.evidenciaId,
          solicitud.motivo.normalize('NFC').trim(),
        );
      }),
    );
  }

  async aprobar(
    sesion: SesionPlataformaActual,
    id: number,
    solicitud: SolicitudAprobacionCorreccion,
  ): Promise<ResultadoCorreccionVinculo> {
    const repositorio = this.repositorio;
    return this.resolver(
      MENSAJE_CORRECCION_INEXISTENTE,
      await disponible(function () {
        return repositorio.aprobar(
          hashDeIdentificadorSesion(sesion.identificador),
          id,
          solicitud.decision,
          solicitud.motivo.normalize('NFC').trim(),
        );
      }),
    );
  }

  private resolver(
    mensajeInexistente: string,
    registrada: CorreccionRegistrada | null,
  ): ResultadoCorreccionVinculo {
    switch (registrada?.resultado) {
      case 'registrada':
        return {
          id: registrada.correccion as number,
          estado: registrada.estado as EstadoCorreccionVinculo,
        };
      case 'reautenticacion':
        throw reautenticacionPendiente();
      case 'inexistente':
        throw new NotFoundException(mensajeInexistente);
      case 'invalida':
        throw new BadRequestException(MENSAJE_DECISION_INVALIDA);
      case 'estado':
      case 'evidencia':
        throw conflicto(MENSAJE_CASO_CAMBIADO, null);
      case 'impedimento':
        throw conflicto(MENSAJE_CORRECCION_IMPEDIDA, registrada.impedimento);
      case 'misma_persona':
        throw new ForbiddenException(MENSAJE_MISMA_PERSONA);
      default:
        throw new ForbiddenException(MENSAJE_PERMISO_PLATAFORMA);
    }
  }
}
