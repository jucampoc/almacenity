import {
  BadRequestException,
  ForbiddenException,
  HttpException,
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
import { RechazosSoporteService } from '../rechazos-soporte/rechazos-soporte.service';
import type { CodigoRechazoAccion } from '../rechazos-soporte/reglas-rechazos-soporte';
import { hashDeIdentificadorSesion } from '../sesiones/sesiones-plataforma.service';
import { ColaCorreoRepository } from './cola-correo.repository';

export const MENSAJE_COLA_INEXISTENTE = 'La cola no existe.';
export const MENSAJE_COLA_CON_PLAZO =
  'El plazo que pidió el proveedor sigue vigente. La cola se puede reanudar cuando pase.';
export const MENSAJE_COLA_VACIA = 'No hay avisos por reanudar en esta cola.';

function rechazoDeReanudacion(resultado: string | undefined): {
  codigo: CodigoRechazoAccion;
  error: HttpException;
} {
  switch (resultado) {
    case 'reautenticacion':
      return { codigo: 'sin_reautenticacion', error: reautenticacionPendiente() };
    case 'invalida':
      return {
        codigo: 'motivo_no_admitido',
        error: new BadRequestException(MENSAJE_MOTIVO_NO_ADMITIDO),
      };
    case 'inexistente':
      return {
        codigo: 'objeto_inexistente',
        error: new NotFoundException(MENSAJE_COLA_INEXISTENTE),
      };
    case 'plazo':
      return {
        codigo: 'plazo_proveedor',
        error: conflicto(MENSAJE_COLA_CON_PLAZO, 'plazo_proveedor'),
      };
    case 'vacia':
      return { codigo: 'estado_no_admitido', error: conflicto(MENSAJE_COLA_VACIA, 'sin_avisos') };
    default:
      return { codigo: 'sin_permiso', error: new ForbiddenException(MENSAJE_PERMISO_PLATAFORMA) };
  }
}

@Injectable()
export class ColaCorreoService {
  private readonly avisosPorMinuto: number;

  constructor(
    private readonly repositorio: ColaCorreoRepository,
    private readonly envio: EnvioEnlacesService,
    private readonly rechazos: RechazosSoporteService,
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
    if (registrada?.resultado === 'registrada') {
      return { id, avisosAfectados: registrada.afectados as number };
    }
    const { codigo, error } = rechazoDeReanudacion(registrada?.resultado);
    await this.rechazos.registrar(sesion, 'reanudacion_cola', id, codigo);
    throw error;
  }
}
