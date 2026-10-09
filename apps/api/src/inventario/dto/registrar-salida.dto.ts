import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDefined,
  IsInt,
  IsNotEmpty,
  IsPositive,
  IsString,
  Length,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import type { LineaSalida, SolicitudRegistrarSalida } from '@almacenity/tipos';
import { MENSAJES_MOVIMIENTOS } from './mensajes-movimientos';

export class LineaSalidaDto implements LineaSalida {
  @IsPositive({ message: MENSAJES_MOVIMIENTOS.varianteEntero })
  @IsInt({ message: MENSAJES_MOVIMIENTOS.varianteEntero })
  @IsDefined({ message: MENSAJES_MOVIMIENTOS.varianteObligatoria })
  varianteId: number;

  @Max(100000, { message: MENSAJES_MOVIMIENTOS.cantidadMaxima })
  @Min(1, { message: MENSAJES_MOVIMIENTOS.cantidadMinima })
  @IsInt({ message: MENSAJES_MOVIMIENTOS.cantidadEntero })
  @IsDefined({ message: MENSAJES_MOVIMIENTOS.cantidadObligatoria })
  cantidad: number;
}

export class RegistrarSalidaDto implements SolicitudRegistrarSalida {
  @ValidateNested({ each: true })
  @Type(function () {
    return LineaSalidaDto;
  })
  @ArrayMaxSize(100, { message: MENSAJES_MOVIMIENTOS.lineasMaximo })
  @ArrayMinSize(1, { message: MENSAJES_MOVIMIENTOS.lineasMinimo })
  @IsArray({ message: MENSAJES_MOVIMIENTOS.lineasArreglo })
  @IsDefined({ message: MENSAJES_MOVIMIENTOS.lineasObligatorias })
  lineas: LineaSalidaDto[];

  @Length(3, 300, { message: MENSAJES_MOVIMIENTOS.motivoLongitud })
  @IsString({ message: MENSAJES_MOVIMIENTOS.motivoTexto })
  @IsNotEmpty({ message: MENSAJES_MOVIMIENTOS.motivoObligatorio })
  motivo: string;
}
