import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CASOS_POR_PAGINA_SOPORTE,
  type CorreccionVinculo,
  type EstadoCorreccionVinculo,
  type PaginaCorreccionesVinculo,
  type ResultadoCorreccionVinculo,
  type SolicitudAprobacionCorreccion,
  type SolicitudCorreccionVinculo,
} from '@almacenity/tipos';
import { MENSAJE_PERMISO_PLATAFORMA } from '../autenticacion/mensajes-plataforma';
import type { SesionPlataformaActual } from '../autenticacion/solicitud-plataforma';
import { disponible } from '../disponibilidad';
import {
  conflicto,
  MENSAJE_CASO_CAMBIADO,
  MENSAJE_CASO_INEXISTENTE,
  MENSAJE_DECISION_INVALIDA,
  MENSAJE_MISMA_PERSONA,
  reautenticacionPendiente,
} from '../reclamos/reclamos-plataforma.service';
import { hashDeIdentificadorSesion } from '../sesiones/sesiones-plataforma.service';
import {
  CorreccionesVinculoRepository,
  type CorreccionRegistrada,
  type FilaCorreccion,
} from './correcciones-vinculo.repository';

export const MENSAJE_CORRECCION_INEXISTENTE = 'La corrección no existe.';
export const MENSAJE_SEPARACION_IMPEDIDA =
  'No se puede separar el vínculo en el estado actual. Nada cambió.';

export interface FiltroListaCorrecciones {
  estado?: EstadoCorreccionVinculo;
  reclamoId?: number;
  pagina?: number;
}

function aCorreccion(fila: FilaCorreccion): CorreccionVinculo {
  return {
    id: fila.id,
    reclamoId: fila.reclamoId,
    empresa: fila.empresa,
    estado: fila.estado,
    motivo: fila.motivo,
    evidencia: { tipo: fila.evidenciaTipo, demostradaEn: fila.evidenciaEn.toISOString() },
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
  constructor(private readonly repositorio: CorreccionesVinculoRepository) {}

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

  async detalle(sesion: SesionPlataformaActual, id: number): Promise<CorreccionVinculo> {
    const repositorio = this.repositorio;
    const filas = await disponible(function () {
      return repositorio.listar(hashDeIdentificadorSesion(sesion.identificador), {
        id,
        limite: 1,
        salto: 0,
      });
    });
    if (filas.length === 0) {
      throw new NotFoundException(MENSAJE_CORRECCION_INEXISTENTE);
    }
    return aCorreccion(filas[0]);
  }

  async proponer(
    sesion: SesionPlataformaActual,
    solicitud: SolicitudCorreccionVinculo,
  ): Promise<ResultadoCorreccionVinculo> {
    const repositorio = this.repositorio;
    return this.resolver(
      MENSAJE_CASO_INEXISTENTE,
      await disponible(function () {
        return repositorio.proponer(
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
        throw conflicto(MENSAJE_SEPARACION_IMPEDIDA, registrada.impedimento);
      case 'misma_persona':
        throw new ForbiddenException(MENSAJE_MISMA_PERSONA);
      default:
        throw new ForbiddenException(MENSAJE_PERMISO_PLATAFORMA);
    }
  }
}
