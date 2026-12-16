import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  AvisoVinculo,
  BloqueoAvisos,
  CierreAviso,
  MotivoRevisionAviso,
  PaginaAvisosEnRevision,
  ResultadoCierreRegistrado,
  ResultadoReenvioAviso,
  SolicitudCierreAviso,
  SolicitudReenvioAviso,
  UltimoIntentoAviso,
} from '@almacenity/tipos';
import type { ResultadoConsultaCorreo } from '../../comun/correo/correo-transaccional';
import { AvisoNoEnviado, EnvioEnlacesService } from '../../seguridad/enlaces/envio-enlaces.service';
import {
  bloqueoDeAvisos,
  claveDeEntrega,
  leerEsperasAvisos,
  VARIABLE_ESPERAS_AVISOS,
} from '../../ventas/compra/reglas-avisos-vinculo';
import { MENSAJE_PERMISO_PLATAFORMA } from '../autenticacion/mensajes-plataforma';
import type { SesionPlataformaActual } from '../autenticacion/solicitud-plataforma';
import { disponible } from '../disponibilidad';
import { conflicto, reautenticacionPendiente } from '../reclamos/respuestas-soporte';
import { hashDeIdentificadorSesion } from '../sesiones/sesiones-plataforma.service';
import {
  AvisosPlataformaRepository,
  type FilaAviso,
  type OrigenAvisos,
} from './avisos-plataforma.repository';

export const MENSAJE_AVISO_INEXISTENTE = 'El aviso no existe.';
export const MENSAJE_AVISO_CAMBIADO =
  'El aviso cambió o ya no está sin entregar. Vuelve a consultarlo antes de reenviarlo.';
export const MENSAJE_AVISO_SIN_CORREO =
  'La cuenta destinataria no tiene un correo de acceso verificado. El aviso se conserva y se podrá reenviar cuando lo verifique.';
export const MENSAJE_AVISO_CON_PLAZO =
  'El proveedor de correo pidió esperar antes de otro envío. Consulta en el aviso desde cuándo se puede reenviar.';
export const MENSAJE_AVISO_INCIERTO =
  'No se sabe si el último envío llegó. Para reenviarlo, acepta de forma expresa que la persona puede recibir el correo dos veces.';
export const AVISOS_EN_REVISION_POR_PAGINA = 20;
export const MENSAJE_LIMITE_REENVIOS =
  'Cada aviso admite tres reenvíos en 24 horas, con al menos 15 minutos entre ellos. Consulta en el aviso desde cuándo se puede reenviar.';
export const MENSAJE_MOTIVO_NO_ADMITIDO =
  'Revisa el motivo: entre 10 y 500 caracteres, sin correos, teléfonos, códigos ni enlaces.';
export const MENSAJE_CIERRE_CAMBIADO =
  'El aviso cambió o ya no tiene un resultado incierto. Vuelve a consultarlo antes de cerrarlo.';
export const MENSAJE_SIN_EVIDENCIA =
  'El proveedor no confirma que entregó este envío. Puedes cerrarlo sin reenvío, con la entrega sin confirmar.';
export const MENSAJE_CONSULTA_FALLIDA =
  'No se pudo consultar al proveedor de correo. El aviso no cambió: inténtalo más tarde.';
export const MENSAJE_REENVIO_INVALIDO = 'Revisa el motivo del reenvío.';

export interface AvisosConBloqueo {
  avisos: AvisoVinculo[];
  bloqueoAvisos: BloqueoAvisos | null;
}

function aFecha(fecha: Date | string | null): string | null {
  return fecha === null ? null : new Date(fecha).toISOString();
}

function aIntento(intento: UltimoIntentoAviso | null): UltimoIntentoAviso | null {
  return (
    intento && {
      ...intento,
      iniciadoEn: new Date(intento.iniciadoEn).toISOString(),
      resueltoEn: aFecha(intento.resueltoEn),
    }
  );
}

function aCierre(cierre: CierreAviso | null): CierreAviso | null {
  return (
    cierre && {
      ...cierre,
      cerradoEn: new Date(cierre.cerradoEn).toISOString(),
      evidenciaEn: aFecha(cierre.evidenciaEn),
    }
  );
}

function proximoIntento(
  fila: Pick<FilaAviso, 'motivoRevision' | 'proximoIntentoEn' | 'plazoProveedorEn'>,
): string | null {
  if (fila.motivoRevision || !fila.proximoIntentoEn) {
    return null;
  }
  return new Date(
    Math.max(fila.proximoIntentoEn.getTime(), fila.plazoProveedorEn?.getTime() ?? 0),
  ).toISOString();
}

function aAviso(
  { ambitoIntento, ...fila }: FilaAviso,
  ambito: string,
  admiteConsulta: boolean,
): AvisoVinculo {
  return {
    ...fila,
    cierre: aCierre(fila.cierre),
    reanudadoEn: aFecha(fila.reanudadoEn),
    entregaConsultable:
      admiteConsulta && fila.motivoRevision === 'resultado_incierto' && ambitoIntento === ambito,
    proximoIntentoEn: proximoIntento(fila),
    ultimoIntento: aIntento(fila.ultimoIntento),
    resueltoEn: fila.resueltoEn?.toISOString() ?? null,
    reenvioDisponibleEn: fila.reenvioDisponibleEn?.toISOString() ?? null,
    plazoProveedorEn: fila.estado === 'cerrado' ? null : aFecha(fila.plazoProveedorEn),
    reenvios: fila.reenvios.map(function (reenvio) {
      return {
        ...reenvio,
        solicitadoEn: new Date(reenvio.solicitadoEn).toISOString(),
        anterior: {
          ...reenvio.anterior,
          resueltoEn: new Date(reenvio.anterior.resueltoEn).toISOString(),
        },
      };
    }),
  };
}

@Injectable()
export class AvisosPlataformaService {
  private readonly esperasMs: number[] | null;

  constructor(
    private readonly repositorio: AvisosPlataformaRepository,
    private readonly envio: EnvioEnlacesService,
    configuracion: ConfigService,
  ) {
    this.esperasMs = leerEsperasAvisos(configuracion.get<string>(VARIABLE_ESPERAS_AVISOS));
  }

  async listar(hashSesion: string, origen: OrigenAvisos): Promise<AvisosConBloqueo> {
    const repositorio = this.repositorio;
    const ambito = this.envio.ambito().huella;
    const filas = await disponible(function () {
      return repositorio.listar(hashSesion, origen, ambito);
    });
    const admiteConsulta = this.envio.admiteConsulta();
    return {
      avisos: filas.map(function (fila) {
        return aAviso(fila, ambito, admiteConsulta);
      }),
      bloqueoAvisos: bloqueoDeAvisos(this.esperasMs, this.envio.disponible()),
    };
  }

  async enRevision(
    sesion: SesionPlataformaActual,
    motivo: MotivoRevisionAviso | null,
    pagina: number,
  ): Promise<PaginaAvisosEnRevision> {
    const repositorio = this.repositorio;
    const ambito = this.envio.ambito().huella;
    const porPagina = AVISOS_EN_REVISION_POR_PAGINA;
    const filas = await disponible(function () {
      return repositorio.enRevision(
        hashDeIdentificadorSesion(sesion.identificador),
        motivo,
        ambito,
        (pagina - 1) * porPagina,
        porPagina,
      );
    });
    return {
      avisos: filas.map(function (fila) {
        return {
          id: fila.id,
          empresa: fila.empresa,
          tipo: fila.tipo,
          correccionId: fila.correccionId,
          reclamoId: fila.reclamoId,
          generacion: fila.generacion,
          intentos: fila.intentos,
          motivoRevision: fila.motivoRevision,
          destinatarioVerificado: fila.destinatarioVerificado,
          revisionDesde: fila.revisionDesde.toISOString(),
          plazoProveedorEn: aFecha(fila.plazoProveedorEn),
          reenvioDisponibleEn: aFecha(fila.reenvioDisponibleEn),
          ultimoIntento: aIntento(fila.ultimoIntento),
        };
      }),
      total: filas[0]?.total ?? 0,
      pagina,
      porPagina,
    };
  }

  async reenviar(
    sesion: SesionPlataformaActual,
    id: number,
    solicitud: SolicitudReenvioAviso,
  ): Promise<ResultadoReenvioAviso> {
    const repositorio = this.repositorio;
    const ambito = this.envio.ambito().huella;
    const registrado = await disponible(function () {
      return repositorio.reenviar(hashDeIdentificadorSesion(sesion.identificador), {
        id,
        generacion: solicitud.generacion,
        motivo: solicitud.motivo.normalize('NFC').trim(),
        ambito,
        aceptaDuplicado: solicitud.aceptaDuplicado ?? false,
      });
    });
    switch (registrado?.resultado) {
      case 'registrada':
        return { id, generacion: registrado.generacion as number };
      case 'reautenticacion':
        throw reautenticacionPendiente();
      case 'invalida':
        throw new BadRequestException(MENSAJE_REENVIO_INVALIDO);
      case 'inexistente':
        throw new NotFoundException(MENSAJE_AVISO_INEXISTENTE);
      case 'estado':
        throw conflicto(MENSAJE_AVISO_CAMBIADO, null);
      case 'sin_correo':
        throw conflicto(MENSAJE_AVISO_SIN_CORREO, 'sin_correo_verificado');
      case 'plazo':
        throw conflicto(MENSAJE_AVISO_CON_PLAZO, 'plazo_proveedor');
      case 'limite':
        throw new HttpException(MENSAJE_LIMITE_REENVIOS, HttpStatus.TOO_MANY_REQUESTS);
      case 'incierto':
        throw conflicto(MENSAJE_AVISO_INCIERTO, 'resultado_incierto');
      default:
        throw new ForbiddenException(MENSAJE_PERMISO_PLATAFORMA);
    }
  }

  async cerrar(
    sesion: SesionPlataformaActual,
    id: number,
    solicitud: SolicitudCierreAviso,
  ): Promise<ResultadoCierreRegistrado> {
    const repositorio = this.repositorio;
    const hash = hashDeIdentificadorSesion(sesion.identificador);
    if (solicitud.resultado === 'entrega_confirmada') {
      await this.exigirEntregaConfirmada(hash, id, solicitud.generacion);
    }
    const registrado = await disponible(function () {
      return repositorio.cerrar(hash, {
        id,
        generacion: solicitud.generacion,
        resultado: solicitud.resultado,
        motivo: solicitud.motivo.normalize('NFC').trim(),
      });
    });
    switch (registrado) {
      case 'registrada':
        return { id, resultado: solicitud.resultado };
      case 'invalida':
        throw new BadRequestException(MENSAJE_MOTIVO_NO_ADMITIDO);
      default:
        throw this.errorDeCierre(registrado);
    }
  }

  private errorDeCierre(resultado: string | undefined | null): HttpException {
    switch (resultado) {
      case 'reautenticacion':
        return reautenticacionPendiente();
      case 'inexistente':
        return new NotFoundException(MENSAJE_AVISO_INEXISTENTE);
      case 'estado':
        return conflicto(MENSAJE_CIERRE_CAMBIADO, null);
      default:
        return new ForbiddenException(MENSAJE_PERMISO_PLATAFORMA);
    }
  }

  private async exigirEntregaConfirmada(
    hash: string,
    id: number,
    generacion: number,
  ): Promise<void> {
    const repositorio = this.repositorio;
    const preparado = await disponible(function () {
      return repositorio.prepararCierre(hash, id, generacion);
    });
    if (preparado?.resultado !== 'lista') {
      throw this.errorDeCierre(preparado?.resultado);
    }
    if (!this.envio.admiteConsulta() || preparado.ambito !== this.envio.ambito().huella) {
      throw conflicto(MENSAJE_SIN_EVIDENCIA, 'sin_evidencia');
    }
    let respuesta: ResultadoConsultaCorreo;
    try {
      respuesta = await this.envio.consultar(
        claveDeEntrega(preparado.identificador as string, generacion),
      );
    } catch (error) {
      if (error instanceof AvisoNoEnviado && error.reintentarEnSegundos !== undefined) {
        throw conflicto(MENSAJE_AVISO_CON_PLAZO, 'plazo_proveedor');
      }
      throw new ServiceUnavailableException(MENSAJE_CONSULTA_FALLIDA);
    }
    if (respuesta !== 'entregado') {
      throw conflicto(MENSAJE_SIN_EVIDENCIA, 'sin_evidencia');
    }
  }
}
