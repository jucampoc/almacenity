import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  DESCUENTO_MAXIMO,
  DESCUENTO_MINIMO,
  type SolicitudActualizarProducto,
} from '@almacenity/tipos';
import { MENSAJES_INVENTARIO } from './mensajes-inventario';

export class ActualizarProductoDto implements SolicitudActualizarProducto {
  @MaxLength(150, { message: MENSAJES_INVENTARIO.nombreLongitud })
  @IsString({ message: MENSAJES_INVENTARIO.nombreTexto })
  @IsNotEmpty({ message: MENSAJES_INVENTARIO.nombreObligatorio })
  @IsOptional()
  nombre?: string;

  @MaxLength(1000, { message: MENSAJES_INVENTARIO.descripcionLongitud })
  @IsString({ message: MENSAJES_INVENTARIO.descripcionTexto })
  @IsOptional()
  descripcion?: string | null;

  @IsPositive({ message: MENSAJES_INVENTARIO.categoriaEntero })
  @IsInt({ message: MENSAJES_INVENTARIO.categoriaEntero })
  @IsOptional()
  categoriaId?: number;

  @IsBoolean({ message: MENSAJES_INVENTARIO.activoBooleano })
  @IsOptional()
  activo?: boolean;

  @Max(DESCUENTO_MAXIMO, { message: MENSAJES_INVENTARIO.descuentoRango })
  @Min(DESCUENTO_MINIMO, { message: MENSAJES_INVENTARIO.descuentoRango })
  @IsNumber(
    { maxDecimalPlaces: 2, allowNaN: false, allowInfinity: false },
    { message: MENSAJES_INVENTARIO.descuentoNumero },
  )
  @IsOptional()
  descuentoPorcentaje?: number | null;
}
