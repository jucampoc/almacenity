import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AlertasService } from '../../comun/alertas/alertas.service';
import { ConexionLimitesService } from '../conexion/conexion-limites.service';
import { ALMACEN_MEMORIA, tipoDeAlmacenLimites } from './almacen-limites.provider';
import { leerClavesLimites, VARIABLE_CLAVES_ANTERIORES } from './huella-claves';

interface ClaveEnUso {
  id: string;
  venceEn: Date;
}

export function mensajeRetiroAnticipado(venceEn: Date): string {
  return `Se retiró una clave de límites que todavía protege contadores vigentes. Devuélvela a ${VARIABLE_CLAVES_ANTERIORES} hasta ${venceEn.toISOString()}.`;
}

@Injectable()
export class RetiroClavesLimitesService implements OnApplicationBootstrap {
  private readonly registro = new Logger('ClavesLimites');

  constructor(
    private readonly conexion: ConexionLimitesService,
    private readonly alertas: AlertasService,
    private readonly configuracion: ConfigService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const { activa, anteriores } = leerClavesLimites(this.configuracion);
    if (!activa || tipoDeAlmacenLimites(this.configuracion) === ALMACEN_MEMORIA) {
      return;
    }
    const conocidas = [activa, ...anteriores].map(function (clave) {
      return clave.id;
    });
    let enUso: ClaveEnUso[];
    try {
      enUso = await this.conexion.ejecutar(function (cliente) {
        return cliente.$queryRaw<ClaveEnUso[]>`
          SELECT "id_clave" AS "id", "vence_en" AS "venceEn" FROM public.claves_limites_en_uso()`;
      });
    } catch {
      this.alertas.emitir('limitador_no_disponible', { operacion: 'revision_de_claves' });
      return;
    }
    const vencimientos = enUso
      .filter(function (clave) {
        return !conocidas.includes(clave.id);
      })
      .map(function (clave) {
        return clave.venceEn.getTime();
      });
    if (vencimientos.length === 0) {
      return;
    }
    const mensaje = mensajeRetiroAnticipado(new Date(Math.max(...vencimientos)));
    if (this.configuracion.get<string>('NODE_ENV') === 'production') {
      throw new Error(mensaje);
    }
    this.registro.warn(mensaje);
  }
}
