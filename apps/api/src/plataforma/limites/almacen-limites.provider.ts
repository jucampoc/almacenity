import type { Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ALMACEN_LIMITES_PLATAFORMA, type AlmacenLimitesPlataforma } from './almacen-limites';
import { AlmacenLimitesMemoria } from './almacen-limites-memoria';

export function crearAlmacenLimites(configuracion: ConfigService): AlmacenLimitesPlataforma | null {
  if (configuracion.get<string>('NODE_ENV') === 'production') {
    return null;
  }
  return new AlmacenLimitesMemoria();
}

export const PROVEEDOR_ALMACEN_LIMITES: Provider = {
  provide: ALMACEN_LIMITES_PLATAFORMA,
  inject: [ConfigService],
  useFactory: crearAlmacenLimites,
};
