import { Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsDefined, IsInt, IsPositive } from 'class-validator';
import { MENSAJES_INVENTARIO } from './mensajes-inventario';

export const MAXIMO_VARIANTES_CARRITO = 100;

function separarIds({ value }: { value: unknown }): unknown {
  if (typeof value !== 'string') {
    return value;
  }
  return value.split(',').map(function (parte) {
    return parte.trim() === '' ? Number.NaN : Number(parte);
  });
}

export class ListarVariantesCarritoDto {
  @IsPositive({ each: true, message: MENSAJES_INVENTARIO.idsEnteros })
  @IsInt({ each: true, message: MENSAJES_INVENTARIO.idsEnteros })
  @ArrayMaxSize(MAXIMO_VARIANTES_CARRITO, { message: MENSAJES_INVENTARIO.idsMaximo })
  @ArrayMinSize(1, { message: MENSAJES_INVENTARIO.idsObligatorios })
  @IsArray({ message: MENSAJES_INVENTARIO.idsEnteros })
  @IsDefined({ message: MENSAJES_INVENTARIO.idsObligatorios })
  @Transform(separarIds)
  ids: number[];
}
