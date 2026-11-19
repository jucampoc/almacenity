import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDefined,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  DESCUENTO_MAXIMO,
  DESCUENTO_MINIMO,
  type SolicitudCrearProducto,
  type SolicitudVarianteNueva,
} from '@almacenity/tipos';
import { MENSAJES_INVENTARIO, PATRON_CODIGO } from './mensajes-inventario';

export class VarianteNuevaDto implements SolicitudVarianteNueva {
  @MaxLength(60, { message: MENSAJES_INVENTARIO.varianteNombreLongitud })
  @IsString({ message: MENSAJES_INVENTARIO.varianteNombreTexto })
  @IsOptional()
  nombre?: string;

  @MaxLength(30, { message: MENSAJES_INVENTARIO.varianteCodigoLongitud })
  @Matches(PATRON_CODIGO, { message: MENSAJES_INVENTARIO.varianteCodigoFormato })
  @IsString({ message: MENSAJES_INVENTARIO.varianteCodigoTexto })
  @IsOptional()
  codigo?: string;

  @Min(0, { message: MENSAJES_INVENTARIO.costoMinimo })
  @IsNumber({ maxDecimalPlaces: 2 }, { message: MENSAJES_INVENTARIO.costoNumero })
  @IsDefined({ message: MENSAJES_INVENTARIO.costoObligatorio })
  costo: number;

  @Min(0, { message: MENSAJES_INVENTARIO.stockMinimoMinimo })
  @IsInt({ message: MENSAJES_INVENTARIO.stockMinimoEntero })
  @IsDefined({ message: MENSAJES_INVENTARIO.stockMinimoObligatorio })
  stockMinimo: number;

  @Min(0, { message: MENSAJES_INVENTARIO.stockInicialMinimo })
  @IsInt({ message: MENSAJES_INVENTARIO.stockInicialEntero })
  @IsOptional()
  stockInicial?: number;
}

export class CrearProductoDto implements SolicitudCrearProducto {
  @MaxLength(30, { message: MENSAJES_INVENTARIO.codigoLongitud })
  @Matches(PATRON_CODIGO, { message: MENSAJES_INVENTARIO.codigoFormato })
  @IsString({ message: MENSAJES_INVENTARIO.codigoTexto })
  @IsNotEmpty({ message: MENSAJES_INVENTARIO.codigoObligatorio })
  codigo: string;

  @MaxLength(150, { message: MENSAJES_INVENTARIO.nombreLongitud })
  @IsString({ message: MENSAJES_INVENTARIO.nombreTexto })
  @IsNotEmpty({ message: MENSAJES_INVENTARIO.nombreObligatorio })
  nombre: string;

  @MaxLength(1000, { message: MENSAJES_INVENTARIO.descripcionLongitud })
  @IsString({ message: MENSAJES_INVENTARIO.descripcionTexto })
  @IsOptional()
  descripcion?: string;

  @IsPositive({ message: MENSAJES_INVENTARIO.categoriaEntero })
  @IsInt({ message: MENSAJES_INVENTARIO.categoriaEntero })
  @IsDefined({ message: MENSAJES_INVENTARIO.categoriaObligatoria })
  categoriaId: number;

  @Min(0, { message: MENSAJES_INVENTARIO.precioMinimo })
  @IsNumber({ maxDecimalPlaces: 2 }, { message: MENSAJES_INVENTARIO.precioNumero })
  @IsDefined({ message: MENSAJES_INVENTARIO.precioObligatorio })
  precio: number;

  @Max(DESCUENTO_MAXIMO, { message: MENSAJES_INVENTARIO.descuentoRango })
  @Min(DESCUENTO_MINIMO, { message: MENSAJES_INVENTARIO.descuentoRango })
  @IsNumber(
    { maxDecimalPlaces: 2, allowNaN: false, allowInfinity: false },
    { message: MENSAJES_INVENTARIO.descuentoNumero },
  )
  @IsOptional()
  descuentoPorcentaje?: number | null;

  @IsBoolean({ message: MENSAJES_INVENTARIO.manejaVariantesBooleano })
  @IsDefined({ message: MENSAJES_INVENTARIO.manejaVariantesObligatorio })
  manejaVariantes: boolean;

  @ValidateNested({ each: true })
  @Type(function () {
    return VarianteNuevaDto;
  })
  @ArrayMaxSize(50, { message: MENSAJES_INVENTARIO.variantesCantidad })
  @ArrayMinSize(1, { message: MENSAJES_INVENTARIO.variantesCantidad })
  @IsArray({ message: MENSAJES_INVENTARIO.variantesArreglo })
  @IsDefined({ message: MENSAJES_INVENTARIO.variantesObligatorias })
  variantes: VarianteNuevaDto[];
}
