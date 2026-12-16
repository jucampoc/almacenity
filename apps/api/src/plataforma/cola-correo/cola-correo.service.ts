import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ColasCorreo, ResultadoReanudacionCola } from '@almacenity/tipos';
import { EnvioEnlacesService } from '../../seguridad/enlaces/envio-enlaces.service';
import {
  leerAvisosPorMinuto,
  VARIABLE_AVISOS_POR_MINUTO,
} from '../../ventas/compra/reglas-avisos-vinculo';
import { MENSAJE_PERMISO_PLATAFORMA } from '../autenticacion/mensajes-plataforma';
import type { SesionPlataformaActual } from '../autenticacion/solicitud-plataforma';
import { MENSAJE_MOTIVO_NO_ADMITIDO } from '../avisos-vinculo/avisos-plataforma.service';
import { disponible } from '../disponibilidad';
import { conflicto, reautenticacionPendiente } from '../reclamos/respuestas-soporte';
import { hashDeIdentificadorSesion } from '../sesiones/sesiones-plataforma.service';
import { ColaCorreoRepository } from './cola-correo.repository';

export const MENSAJE_COLA_INEXISTENTE = 'La cola no existe.';
export const MENSAJE_COLA_CON_PLAZO =
  'El plazo que pidió el proveedor sigue vigente. La cola se puede reanudar cuando pase.';
export const MENSAJE_COLA_VACIA = 'No hay avisos por reanudar en esta cola.';

@Injectable()
export class ColaCorreoService {
  private readonly avisosPorMinuto: number;

  constructor(
    private readonly repositorio: ColaCorreoRepository,
    private readonly envio: EnvioEnlacesService,
    configuracion: ConfigService,
  ) {
    this.avisosPorMinuto = leerAvisosPorMinuto(
      configuracion.get<string>(VARIABLE_AVISOS_POR_MINUTO),
    );
  }

  async listar(sesion: SesionPlataformaActual): Promise<ColasCorreo> {
    const repositorio = this.repositorio;
    const ambito = this.envio.ambito().huella;
    const filas = await disponible(function () {
      return repositorio.listar(hashDeIdentificadorSesion(sesion.identificador), ambito);
    });
    return {
      colas: filas.map(function (fila) {
        return {
          ...fila,
          plazoEn: fila.plazoEn?.toISOString() ?? null,
          ultimaReanudacion: fila.ultimaReanudacion && {
            ...fila.ultimaReanudacion,
            reanudadaEn: new Date(fila.ultimaReanudacion.reanudadaEn).toISOString(),
          },
        };
      }),
      avisosPorMinuto: this.avisosPorMinuto,
    };
  }

  async reanudar(
    sesion: SesionPlataformaActual,
    id: string,
    motivo: string,
  ): Promise<ResultadoReanudacionCola> {
    const repositorio = this.repositorio;
    const registrada = await disponible(function () {
      return repositorio.reanudar(
        hashDeIdentificadorSesion(sesion.identificador),
        id,
        motivo.normalize('NFC').trim(),
      );
    });
    switch (registrada?.resultado) {
      case 'registrada':
        return { id, avisosAfectados: registrada.afectados as number };
      case 'reautenticacion':
        throw reautenticacionPendiente();
      case 'invalida':
        throw new BadRequestException(MENSAJE_MOTIVO_NO_ADMITIDO);
      case 'inexistente':
        throw new NotFoundException(MENSAJE_COLA_INEXISTENTE);
      case 'plazo':
        throw conflicto(MENSAJE_COLA_CON_PLAZO, 'plazo_proveedor');
      case 'vacia':
        throw conflicto(MENSAJE_COLA_VACIA, 'sin_avisos');
      default:
        throw new ForbiddenException(MENSAJE_PERMISO_PLATAFORMA);
    }
  }
}
