import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  AvisoVinculo,
  BloqueoAvisos,
  ResultadoReenvioAviso,
  SolicitudReenvioAviso,
} from '@almacenity/tipos';
import { EnvioEnlacesService } from '../../seguridad/enlaces/envio-enlaces.service';
import {
  bloqueoDeAvisos,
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
export const MENSAJE_LIMITE_REENVIOS =
  'Cada aviso admite tres reenvíos en 24 horas, con al menos 15 minutos entre ellos. Consulta en el aviso desde cuándo se puede reenviar.';
export const MENSAJE_REENVIO_INVALIDO = 'Revisa el motivo del reenvío.';

export interface AvisosConBloqueo {
  avisos: AvisoVinculo[];
  bloqueoAvisos: BloqueoAvisos | null;
}

function aAviso(fila: FilaAviso): AvisoVinculo {
  return {
    ...fila,
    proximoIntentoEn: fila.enRevision ? null : (fila.proximoIntentoEn?.toISOString() ?? null),
    resueltoEn: fila.resueltoEn?.toISOString() ?? null,
    reenvioDisponibleEn: fila.reenvioDisponibleEn?.toISOString() ?? null,
    plazoProveedorEn: fila.plazoProveedorEn?.toISOString() ?? null,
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
    const filas = await disponible(function () {
      return repositorio.listar(hashSesion, origen);
    });
    return {
      avisos: filas.map(aAviso),
      bloqueoAvisos: bloqueoDeAvisos(this.esperasMs, this.envio.disponible()),
    };
  }

  async reenviar(
    sesion: SesionPlataformaActual,
    id: number,
    solicitud: SolicitudReenvioAviso,
  ): Promise<ResultadoReenvioAviso> {
    const repositorio = this.repositorio;
    const registrado = await disponible(function () {
      return repositorio.reenviar(
        hashDeIdentificadorSesion(sesion.identificador),
        id,
        solicitud.generacion,
        solicitud.motivo.normalize('NFC').trim(),
      );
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
      default:
        throw new ForbiddenException(MENSAJE_PERMISO_PLATAFORMA);
    }
  }
}
