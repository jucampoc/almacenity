import { Inject, Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AlertasService } from '../../comun/alertas/alertas.service';
import {
  ALMACEN_LIMITES_PLATAFORMA,
  type AlmacenLimitesPlataforma,
} from '../../plataforma/limites/almacen-limites';
import {
  ALMACEN_MEMORIA,
  tipoDeAlmacenLimites,
} from '../../plataforma/limites/almacen-limites.provider';
import { TareasCuentasService } from '../cuentas/tareas-cuentas';
import { DeteccionesAccesoRepository } from './detecciones-acceso.repository';
import {
  claveDeDeteccion,
  leerUmbralesDeteccion,
  type TipoDeteccion,
  type UmbralesDeteccion,
} from './reglas-deteccion-accesos';

export interface AccesoObservado {
  operacion: string;
  ip: string;
  empresa: string;
  identificador: string;
  bloqueada: boolean;
}

@Injectable()
export class DeteccionAccesosService {
  readonly umbrales: UmbralesDeteccion;
  private readonly conMetricas: boolean;

  constructor(
    @Optional()
    @Inject(ALMACEN_LIMITES_PLATAFORMA)
    private readonly almacen: AlmacenLimitesPlataforma | null,
    private readonly repositorio: DeteccionesAccesoRepository,
    private readonly alertas: AlertasService,
    private readonly tareas: TareasCuentasService,
    configuracion: ConfigService,
  ) {
    this.umbrales = leerUmbralesDeteccion(configuracion);
    this.conMetricas = tipoDeAlmacenLimites(configuracion) !== ALMACEN_MEMORIA;
  }

  observar(acceso: AccesoObservado): void {
    const almacen = this.almacen;
    if (!almacen || (!acceso.bloqueada && !this.umbrales.repartidos)) {
      return;
    }
    const revisar = this.revisar.bind(this);
    const alertas = this.alertas;
    this.tareas.lanzar('detección de accesos', async function () {
      try {
        await revisar(almacen, acceso);
      } catch {
        alertas.emitirAgrupada('limitador_no_disponible', { operacion: 'deteccion_accesos' });
      }
    });
  }

  private async revisar(almacen: AlmacenLimitesPlataforma, acceso: AccesoObservado): Promise<void> {
    if (acceso.bloqueada) {
      await this.contarBloqueo(almacen, acceso);
    }
    await this.contarRepartidos(almacen, acceso);
  }

  private async contarBloqueo(
    almacen: AlmacenLimitesPlataforma,
    { operacion, empresa, identificador }: AccesoObservado,
  ): Promise<void> {
    await this.sumar('bloqueo_cuenta', operacion);
    const { repetidos } = this.umbrales;
    if (!repetidos) {
      return;
    }
    const { total } = await almacen.contar(
      claveDeDeteccion(operacion, 'bloqueos', empresa, identificador),
      repetidos.ventanaMs,
    );
    if (total >= repetidos.umbral) {
      await this.detectar('bloqueos_repetidos', operacion, repetidos.umbral);
    }
  }

  private async contarRepartidos(
    almacen: AlmacenLimitesPlataforma,
    { operacion, ip, empresa, identificador }: AccesoObservado,
  ): Promise<void> {
    const { repartidos } = this.umbrales;
    if (!repartidos) {
      return;
    }
    const { ventanaMs } = repartidos;
    async function distintos(par: string, grupo: string): Promise<number | null> {
      const visto = await almacen.contar(par, ventanaMs);
      return visto.total === 1 ? (await almacen.contar(grupo, ventanaMs)).total : null;
    }
    const identificadores = await distintos(
      claveDeDeteccion(operacion, 'par_origen', ip, empresa, identificador),
      claveDeDeteccion(operacion, 'origen', ip),
    );
    if (identificadores === repartidos.identificadores) {
      await this.detectar('identificadores_por_origen', operacion, repartidos.identificadores);
    }
    const origenes = await distintos(
      claveDeDeteccion(operacion, 'par_empresa', empresa, ip),
      claveDeDeteccion(operacion, 'empresa', empresa),
    );
    if (origenes === repartidos.origenes) {
      await this.detectar('origenes_por_empresa', operacion, repartidos.origenes);
    }
  }

  private async detectar(tipo: TipoDeteccion, operacion: string, umbral: number): Promise<void> {
    this.alertas.emitirAgrupada('deteccion_acceso', { tipo, operacion, umbral });
    await this.sumar(tipo, operacion);
  }

  private async sumar(tipo: TipoDeteccion, operacion: string): Promise<void> {
    if (this.conMetricas) {
      await this.repositorio.sumar(tipo, operacion);
    }
  }
}
