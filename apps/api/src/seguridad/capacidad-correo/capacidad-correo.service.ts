import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AlertasService } from '../../comun/alertas/alertas.service';
import { mensajeDemasiadosIntentos } from '../../comun/limites/guard-limites';
import { MENSAJE_PLATAFORMA_NO_DISPONIBLE } from '../../plataforma/autenticacion/mensajes-plataforma';
import { disponible } from '../../plataforma/disponibilidad';
import {
  ALMACEN_LIMITES_PLATAFORMA,
  type AlmacenLimitesPlataforma,
  type ConteoSolicitudes,
} from '../../plataforma/limites/almacen-limites';
import { normalizarCorreoCuenta } from '../enlaces/vigencias-enlaces';
import {
  CLAVE_CAPACIDAD_EXCEDENTE,
  CLAVE_CAPACIDAD_GLOBAL,
  claveDeParte,
  claveExcedenteDestinatario,
  leerCapacidadGlobal,
  VENTANA_CAPACIDAD_GLOBAL_MS,
  VENTANA_EXCEDENTE_DESTINATARIO_MS,
  type CapacidadGlobal,
} from './reglas-capacidad-correo';

export interface ReservaCapacidad {
  operacion: string;
  empresa: string;
  clave: string;
  limite: number;
  ventanaMs: number;
  destinatario: string;
  origen?: string;
  admiteExcedente: boolean;
  enviaCorreo: boolean;
}

export class CapacidadAgotada extends HttpException {
  constructor(readonly segundos: number) {
    super(mensajeDemasiadosIntentos(segundos), HttpStatus.TOO_MANY_REQUESTS);
  }
}

function agotada(conteo: ConteoSolicitudes): CapacidadAgotada {
  return new CapacidadAgotada(Math.max(1, Math.ceil(conteo.restanteMs / 1000)));
}

@Injectable()
export class CapacidadCorreoService {
  readonly capacidad: CapacidadGlobal;

  constructor(
    @Optional()
    @Inject(ALMACEN_LIMITES_PLATAFORMA)
    private readonly almacen: AlmacenLimitesPlataforma | null,
    private readonly alertas: AlertasService,
    configuracion: ConfigService,
  ) {
    this.capacidad = leerCapacidadGlobal(configuracion);
  }

  private contar(clave: string, ventanaMs: number): Promise<ConteoSolicitudes> {
    const almacen = this.almacen;
    if (!almacen) {
      throw new ServiceUnavailableException(MENSAJE_PLATAFORMA_NO_DISPONIBLE);
    }
    return disponible(function () {
      return almacen.contar(clave, ventanaMs);
    });
  }

  private avisar(operacion: string, dimension: string, umbral: number): void {
    this.alertas.emitirAgrupada('limite_operacion_alcanzado', { operacion, dimension, umbral });
  }

  async reservar(reserva: ReservaCapacidad): Promise<void> {
    const { operacion, empresa, ventanaMs, origen } = reserva;
    const destinatario = await this.contar(
      claveDeParte(operacion, 'destinatario', empresa, reserva.destinatario),
      ventanaMs,
    );
    const deOrigen = origen
      ? await this.contar(claveDeParte(operacion, 'origen', empresa, origen), ventanaMs)
      : null;
    const total = await this.contar(reserva.clave, ventanaMs);
    if (total.total > reserva.limite) {
      this.avisar(operacion, 'capacidad_empresa', reserva.limite);
      const sinUso = destinatario.total === 1 && (deOrigen === null || deOrigen.total === 1);
      if (!reserva.admiteExcedente || !sinUso) {
        throw agotada(total);
      }
      await this.reservarExcedente(reserva, total);
      return;
    }
    if (reserva.enviaCorreo) {
      await this.reservarGlobal(operacion);
    }
  }

  private async reservarExcedente(
    { operacion, empresa, destinatario, enviaCorreo }: ReservaCapacidad,
    total: ConteoSolicitudes,
  ): Promise<void> {
    const { excedente } = this.capacidad;
    if (excedente === null) {
      throw agotada(total);
    }
    if (!enviaCorreo) {
      await this.contarExcedente(operacion, excedente);
      return;
    }
    const clave = claveExcedenteDestinatario(
      operacion,
      empresa,
      normalizarCorreoCuenta(destinatario),
    );
    const cupo = await this.contar(clave, VENTANA_EXCEDENTE_DESTINATARIO_MS);
    if (cupo.total > 1) {
      throw agotada(cupo);
    }
    try {
      await this.contarExcedente(operacion, excedente);
      await this.reservarGlobal(operacion);
    } catch (error) {
      await this.almacen?.borrar(clave).catch(function () {
        return undefined;
      });
      throw error;
    }
  }

  private async contarExcedente(operacion: string, excedente: number): Promise<void> {
    const conteo = await this.contar(CLAVE_CAPACIDAD_EXCEDENTE, VENTANA_CAPACIDAD_GLOBAL_MS);
    if (conteo.total > excedente) {
      this.avisar(operacion, 'capacidad_excedente', excedente);
      throw agotada(conteo);
    }
  }

  async reservarGlobal(operacion: string): Promise<void> {
    const { global } = this.capacidad;
    if (global === null) {
      return;
    }
    const conteo = await this.contar(CLAVE_CAPACIDAD_GLOBAL, VENTANA_CAPACIDAD_GLOBAL_MS);
    if (conteo.total > global) {
      this.avisar(operacion, 'capacidad_global', global);
      throw agotada(conteo);
    }
  }
}
