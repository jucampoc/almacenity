import type { Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BuzonLocalCorreo } from './buzon-local-correo';
import {
  CORREO_TRANSACCIONAL,
  CorreoNoConfigurado,
  ErrorCorreoTransaccional,
  MENSAJE_CANAL_DESCONOCIDO,
  type CorreoTransaccional,
} from './correo-transaccional';

export const VARIABLE_CANAL_CORREO_CUENTAS = 'CORREO_CUENTAS_CANAL';
export const CANAL_BUZON_LOCAL = 'buzon_local';

export function crearCorreoTransaccional(
  canal: string | undefined,
  entorno: string | undefined,
): CorreoTransaccional {
  const valor = (canal ?? '').trim();
  if (valor === '') {
    return new CorreoNoConfigurado();
  }
  if (valor === CANAL_BUZON_LOCAL) {
    return new BuzonLocalCorreo(entorno);
  }
  throw new ErrorCorreoTransaccional(MENSAJE_CANAL_DESCONOCIDO);
}

export const PROVEEDOR_CORREO_TRANSACCIONAL: Provider = {
  provide: CORREO_TRANSACCIONAL,
  inject: [ConfigService],
  useFactory: function (configuracion: ConfigService): CorreoTransaccional {
    return crearCorreoTransaccional(
      configuracion.get<string>(VARIABLE_CANAL_CORREO_CUENTAS),
      configuracion.get<string>('NODE_ENV'),
    );
  },
};
