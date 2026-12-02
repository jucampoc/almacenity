import { Inject, Injectable, Optional, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MENSAJE_PLATAFORMA_NO_DISPONIBLE } from '../autenticacion/mensajes-plataforma';
import { disponible } from '../disponibilidad';
import { ALMACEN_LIMITES_PLATAFORMA, type AlmacenLimitesPlataforma } from './almacen-limites';
import {
  claveDeIdentificador,
  claveDeIp,
  esperaRestanteMs,
  FALLOS_POR_IDENTIFICADOR,
  FALLOS_POR_IP_POR_DEFECTO,
  VARIABLE_FALLOS_POR_IP,
  VENTANA_FALLOS_PLATAFORMA_MS,
} from './reglas-limites';

export type TipoIdentificador = 'correo' | 'operador';

export interface ClavesIntento {
  identificador: string;
  ip: string;
}

export function leerFallosPorIp(valor: string | undefined): number {
  if (valor === undefined || valor.trim() === '') {
    return FALLOS_POR_IP_POR_DEFECTO;
  }
  const numero = Number(valor);
  if (!Number.isInteger(numero) || numero < FALLOS_POR_IDENTIFICADOR) {
    throw new Error(
      `${VARIABLE_FALLOS_POR_IP} debe ser un entero mayor o igual que ${FALLOS_POR_IDENTIFICADOR}.`,
    );
  }
  return numero;
}

@Injectable()
export class LimitesPlataformaService {
  readonly fallosPorIp: number;

  constructor(
    @Optional()
    @Inject(ALMACEN_LIMITES_PLATAFORMA)
    private readonly almacen: AlmacenLimitesPlataforma | null,
    configuracion: ConfigService,
  ) {
    this.fallosPorIp = leerFallosPorIp(configuracion.get<string>(VARIABLE_FALLOS_POR_IP));
  }

  get habilitado(): boolean {
    return this.almacen !== null && this.almacen !== undefined;
  }

  private exigirAlmacen(): AlmacenLimitesPlataforma {
    if (!this.almacen) {
      throw new ServiceUnavailableException(MENSAJE_PLATAFORMA_NO_DISPONIBLE);
    }
    return this.almacen;
  }

  claves(tipo: TipoIdentificador, identificador: string, ip: string): ClavesIntento {
    return { identificador: claveDeIdentificador(tipo, identificador), ip: claveDeIp(ip) };
  }

  async segundosDeEspera(claves: ClavesIntento): Promise<number> {
    const almacen = this.exigirAlmacen();
    const fallosPorIp = this.fallosPorIp;
    const espera = await disponible(async function () {
      const [identificador, ip] = await Promise.all([
        almacen.consultar(claves.identificador, VENTANA_FALLOS_PLATAFORMA_MS),
        almacen.consultar(claves.ip, VENTANA_FALLOS_PLATAFORMA_MS),
      ]);
      const ahora = almacen.ahora();
      return Math.max(
        esperaRestanteMs(
          identificador,
          FALLOS_POR_IDENTIFICADOR,
          VENTANA_FALLOS_PLATAFORMA_MS,
          true,
          ahora,
        ),
        esperaRestanteMs(ip, fallosPorIp, VENTANA_FALLOS_PLATAFORMA_MS, false, ahora),
      );
    });
    return espera > 0 ? Math.max(1, Math.ceil(espera / 1000)) : 0;
  }

  async registrarFallo(claves: ClavesIntento): Promise<void> {
    const almacen = this.exigirAlmacen();
    await disponible(async function () {
      await Promise.all([
        almacen.registrarFallo(claves.identificador, VENTANA_FALLOS_PLATAFORMA_MS),
        almacen.registrarFallo(claves.ip, VENTANA_FALLOS_PLATAFORMA_MS),
      ]);
    });
  }

  async registrarExito(claves: ClavesIntento): Promise<void> {
    const almacen = this.exigirAlmacen();
    await disponible(function () {
      return almacen.borrar(claves.identificador);
    });
  }
}
