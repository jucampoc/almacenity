import { IsDefined, IsISO8601, IsNumber, IsString, Matches, Min } from 'class-validator';
import type { SolicitudProgramarPrecio } from '@almacenity/tipos';
import { MENSAJES_INVENTARIO } from './mensajes-inventario';

export class ProgramarPrecioDto implements SolicitudProgramarPrecio {
  @Min(0, { message: MENSAJES_INVENTARIO.precioMinimo })
  @IsNumber({ maxDecimalPlaces: 2 }, { message: MENSAJES_INVENTARIO.precioNumero })
  @IsDefined({ message: MENSAJES_INVENTARIO.precioObligatorio })
  precio: number;

  @IsISO8601({ strict: true }, { message: MENSAJES_INVENTARIO.vigenteDesdeInvalida })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: MENSAJES_INVENTARIO.vigenteDesdeFormato })
  @IsString({ message: MENSAJES_INVENTARIO.vigenteDesdeFormato })
  @IsDefined({ message: MENSAJES_INVENTARIO.vigenteDesdeObligatoria })
  vigenteDesde: string;
}
