import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ContadorVentana, leerLimiteEntero } from './contador-ventana';

export const VENTANA_FALLOS_MS = 15 * 60_000;
export const LIMITE_FALLOS_POR_DEFECTO = 30;

@Injectable()
export class RegistroFallos extends ContadorVentana {
  constructor(configuracion: ConfigService) {
    super(
      leerLimiteEntero(configuracion, 'LIMITE_FALLOS_POR_IP', LIMITE_FALLOS_POR_DEFECTO),
      VENTANA_FALLOS_MS,
    );
  }
}
