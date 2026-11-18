import { IsDefined, IsInt, IsNumber, IsPositive, Max, Min } from 'class-validator';
import type { SolicitudRegistrarCuadre } from '@almacenity/tipos';
import { MENSAJES_CUADRE } from './mensajes-finanzas';

export class RegistrarCuadreDto implements SolicitudRegistrarCuadre {
  @Max(2147483647, { message: MENSAJES_CUADRE.repartidorValido })
  @IsPositive({ message: MENSAJES_CUADRE.repartidorValido })
  @IsInt({ message: MENSAJES_CUADRE.repartidorValido })
  @IsDefined({ message: MENSAJES_CUADRE.repartidorObligatorio })
  repartidorId: number;

  @Max(9999999999.99, { message: MENSAJES_CUADRE.montoMaximo })
  @Min(0, { message: MENSAJES_CUADRE.montoNoNegativo })
  @IsNumber({ maxDecimalPlaces: 2 }, { message: MENSAJES_CUADRE.montoNumero })
  @IsDefined({ message: MENSAJES_CUADRE.montoObligatorio })
  montoEntregado: number;
}
