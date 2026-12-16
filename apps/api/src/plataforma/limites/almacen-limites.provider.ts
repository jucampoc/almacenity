import type { Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ConexionLimitesService } from '../conexion/conexion-limites.service';
import type { ConexionPlataformaService } from '../conexion/conexion-plataforma.service';
import { ALMACEN_LIMITES_PLATAFORMA, type AlmacenLimitesPlataforma } from './almacen-limites';
import { AlmacenLimitesMemoria } from './almacen-limites-memoria';
import { AlmacenLimitesPostgresql } from './almacen-limites-postgresql';
import { leerClavesLimites } from './huella-claves';

export const VARIABLE_ALMACEN_LIMITES = 'LIMITES_PLATAFORMA_ALMACEN';
export const ALMACEN_POSTGRESQL = 'postgresql';
export const ALMACEN_MEMORIA = 'memoria';
export const MENSAJE_ALMACEN_INVALIDO = `${VARIABLE_ALMACEN_LIMITES} debe ser "${ALMACEN_POSTGRESQL}" o "${ALMACEN_MEMORIA}".`;
export const MENSAJE_MEMORIA_EN_PRODUCCION = `En producción ${VARIABLE_ALMACEN_LIMITES} no puede ser "${ALMACEN_MEMORIA}": los límites de plataforma necesitan el almacén compartido.`;

export function tipoDeAlmacenLimites(configuracion: ConfigService): string {
  const valor = configuracion.get<string>(VARIABLE_ALMACEN_LIMITES)?.trim() || ALMACEN_POSTGRESQL;
  if (valor !== ALMACEN_POSTGRESQL && valor !== ALMACEN_MEMORIA) {
    throw new Error(MENSAJE_ALMACEN_INVALIDO);
  }
  if (valor === ALMACEN_MEMORIA && configuracion.get<string>('NODE_ENV') === 'production') {
    throw new Error(MENSAJE_MEMORIA_EN_PRODUCCION);
  }
  return valor;
}

export function crearAlmacenLimites(
  configuracion: ConfigService,
  conexion: ConexionPlataformaService,
): AlmacenLimitesPlataforma {
  if (tipoDeAlmacenLimites(configuracion) === ALMACEN_MEMORIA) {
    return new AlmacenLimitesMemoria();
  }
  return new AlmacenLimitesPostgresql(conexion, leerClavesLimites(configuracion));
}

export const PROVEEDOR_ALMACEN_LIMITES: Provider = {
  provide: ALMACEN_LIMITES_PLATAFORMA,
  inject: [ConfigService, ConexionLimitesService],
  useFactory: crearAlmacenLimites,
};
