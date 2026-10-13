import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ContadorVentana, leerLimiteEntero } from './contador-ventana';

export const VENTANA_ALTAS_MS = 60 * 60_000;
export const LIMITE_ALTAS_POR_DEFECTO = 10;

@Injectable()
export class RegistroAltas extends ContadorVentana {
  constructor(configuracion: ConfigService) {
    super(
      leerLimiteEntero(configuracion, 'LIMITE_REGISTROS_POR_HORA', LIMITE_ALTAS_POR_DEFECTO),
      VENTANA_ALTAS_MS,
    );
  }
}
