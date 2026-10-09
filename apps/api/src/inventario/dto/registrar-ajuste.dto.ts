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
import type { LineaAjuste, SolicitudRegistrarAjuste } from '@almacenity/tipos';
import { MENSAJES_MOVIMIENTOS } from './mensajes-movimientos';

export class LineaAjusteDto implements LineaAjuste {
  @IsPositive({ message: MENSAJES_MOVIMIENTOS.varianteEntero })
  @IsInt({ message: MENSAJES_MOVIMIENTOS.varianteEntero })
  @IsDefined({ message: MENSAJES_MOVIMIENTOS.varianteObligatoria })
  varianteId: number;

  @Max(1000000, { message: MENSAJES_MOVIMIENTOS.stockContadoMaximo })
  @Min(0, { message: MENSAJES_MOVIMIENTOS.stockContadoMinimo })
  @IsInt({ message: MENSAJES_MOVIMIENTOS.stockContadoEntero })
  @IsDefined({ message: MENSAJES_MOVIMIENTOS.stockContadoObligatorio })
  stockContado: number;
}

export class RegistrarAjusteDto implements SolicitudRegistrarAjuste {
  @ValidateNested({ each: true })
  @Type(function () {
    return LineaAjusteDto;
  })
  @ArrayMaxSize(100, { message: MENSAJES_MOVIMIENTOS.lineasMaximo })
  @ArrayMinSize(1, { message: MENSAJES_MOVIMIENTOS.lineasMinimo })
  @IsArray({ message: MENSAJES_MOVIMIENTOS.lineasArreglo })
  @IsDefined({ message: MENSAJES_MOVIMIENTOS.lineasObligatorias })
  lineas: LineaAjusteDto[];

  @Length(3, 300, { message: MENSAJES_MOVIMIENTOS.motivoLongitud })
  @IsString({ message: MENSAJES_MOVIMIENTOS.motivoTexto })
  @IsNotEmpty({ message: MENSAJES_MOVIMIENTOS.motivoObligatorio })
  motivo: string;
}
