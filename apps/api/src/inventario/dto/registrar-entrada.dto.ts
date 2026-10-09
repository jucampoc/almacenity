import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDefined,
  IsInt,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import type { LineaEntrada, SolicitudRegistrarEntrada } from '@almacenity/tipos';

export class LineaEntradaDto implements LineaEntrada {
  @IsPositive({ message: 'La variante debe ser un número entero positivo' })
  @IsInt({ message: 'La variante debe ser un número entero positivo' })
  @IsDefined({ message: 'La variante es obligatoria' })
  varianteId: number;

  @Max(100000, { message: 'La cantidad no puede ser mayor a 100000' })
  @Min(1, { message: 'La cantidad debe ser al menos 1' })
  @IsInt({ message: 'La cantidad debe ser un número entero' })
  @IsDefined({ message: 'La cantidad es obligatoria' })
  cantidad: number;

  @Min(0, { message: 'El costo unitario no puede ser negativo' })
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'El costo unitario debe ser un número con máximo 2 decimales' },
  )
  @IsDefined({ message: 'El costo unitario es obligatorio' })
  costoUnitario: number;
}

export class RegistrarEntradaDto implements SolicitudRegistrarEntrada {
  @ValidateNested({ each: true })
  @Type(function () {
    return LineaEntradaDto;
  })
  @ArrayMaxSize(100, { message: 'Una entrada puede tener como máximo 100 líneas' })
  @ArrayMinSize(1, { message: 'Una entrada debe tener al menos una línea' })
  @IsArray({ message: 'Las líneas deben ser una lista' })
  @IsDefined({ message: 'Las líneas son obligatorias' })
  lineas: LineaEntradaDto[];

  @MaxLength(300, { message: 'La nota no puede tener más de 300 caracteres' })
  @IsString({ message: 'La nota debe ser un texto' })
  @IsOptional()
  nota?: string;
}
