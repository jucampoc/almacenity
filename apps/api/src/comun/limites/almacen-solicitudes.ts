import { ServiceUnavailableException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { ThrottlerStorage } from '@nestjs/throttler';
import { MENSAJE_PLATAFORMA_NO_DISPONIBLE } from '../../plataforma/autenticacion/mensajes-plataforma';
import type { AlmacenLimitesPlataforma } from '../../plataforma/limites/almacen-limites';
import type { AlertasService } from '../alertas/alertas.service';

export const VARIABLE_ALMACEN_GENERAL = 'LIMITE_GENERAL_ALMACEN';
export const MENSAJE_ALMACEN_GENERAL_INVALIDO = `${VARIABLE_ALMACEN_GENERAL} debe ser "postgresql" o "memoria".`;
export const MENSAJE_GENERAL_EN_MEMORIA = `En producción ${VARIABLE_ALMACEN_GENERAL} no puede ser "memoria": el límite general debe compartirse entre las instancias.`;

type RegistroSolicitudes = Awaited<ReturnType<ThrottlerStorage['increment']>>;

export function generalCompartido(configuracion: ConfigService): boolean {
  const produccion = configuracion.get<string>('NODE_ENV') === 'production';
  const valor =
    configuracion.get<string>(VARIABLE_ALMACEN_GENERAL)?.trim() ||
    (produccion ? 'postgresql' : 'memoria');
  if (valor !== 'postgresql' && valor !== 'memoria') {
    throw new Error(MENSAJE_ALMACEN_GENERAL_INVALIDO);
  }
  if (valor === 'memoria' && produccion) {
    throw new Error(MENSAJE_GENERAL_EN_MEMORIA);
  }
  return valor === 'postgresql';
}

export class AlmacenSolicitudesCompartido implements ThrottlerStorage {
  constructor(
    private readonly almacen: AlmacenLimitesPlataforma,
    private readonly alertas: AlertasService,
  ) {}

  async increment(
    clave: string,
    ventanaMs: number,
    limite: number,
    _bloqueoMs: number,
    nombre: string,
  ): Promise<RegistroSolicitudes> {
    try {
      const { total, restanteMs } = await this.almacen.contar(
        `solicitudes:${nombre}:${clave}`,
        ventanaMs,
      );
      const segundos = Math.max(1, Math.ceil(restanteMs / 1000));
      const bloqueada = total > limite;
      return {
        totalHits: total,
        timeToExpire: segundos,
        isBlocked: bloqueada,
        timeToBlockExpire: bloqueada ? segundos : 0,
      };
    } catch {
      this.alertas.emitirAgrupada('limitador_no_disponible', { limite: nombre });
      throw new ServiceUnavailableException(MENSAJE_PLATAFORMA_NO_DISPONIBLE);
    }
  }
}
