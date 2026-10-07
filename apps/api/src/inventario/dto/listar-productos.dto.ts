import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, IsPositive, IsString, MaxLength } from 'class-validator';
import type { FiltroProductos } from '@almacenity/tipos';
import { MENSAJES_INVENTARIO } from './mensajes-inventario';

function convertirBooleano({ value }: { value: unknown }): unknown {
  if (value === 'true') {
    return true;
  }
  if (value === 'false') {
    return false;
  }
  return value;
}

export class ListarProductosDto implements FiltroProductos {
  @MaxLength(100, { message: MENSAJES_INVENTARIO.busquedaLongitud })
  @IsString({ message: MENSAJES_INVENTARIO.busquedaTexto })
  @IsOptional()
  busqueda?: string;

  @IsPositive({ message: MENSAJES_INVENTARIO.categoriaEntero })
  @IsInt({ message: MENSAJES_INVENTARIO.categoriaEntero })
  @Type(function () {
    return Number;
  })
  @IsOptional()
  categoriaId?: number;

  @IsBoolean({ message: MENSAJES_INVENTARIO.activoBooleano })
  @Transform(convertirBooleano)
  @IsOptional()
  activo?: boolean;

  @IsPositive({ message: MENSAJES_INVENTARIO.ubicacionEntero })
  @IsInt({ message: MENSAJES_INVENTARIO.ubicacionEntero })
  @Type(function () {
    return Number;
  })
  @IsOptional()
  ubicacionId?: number;

  @IsBoolean({ message: MENSAJES_INVENTARIO.sinUbicacionBooleano })
  @Transform(convertirBooleano)
  @IsOptional()
  sinUbicacion?: boolean;
}
