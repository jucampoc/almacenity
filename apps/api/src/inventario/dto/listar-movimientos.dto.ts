import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsPositive,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { TIPOS_MOVIMIENTO, type FiltroMovimientos, type TipoMovimiento } from '@almacenity/tipos';
import { MENSAJES_HISTORIAL } from './mensajes-movimientos';

const PATRON_FECHA = /^\d{4}-\d{2}-\d{2}$/;

function aNumero() {
  return Number;
}

export class ListarMovimientosDto implements FiltroMovimientos {
  @IsPositive({ message: MENSAJES_HISTORIAL.varianteEntero })
  @IsInt({ message: MENSAJES_HISTORIAL.varianteEntero })
  @Type(aNumero)
  @IsOptional()
  varianteId?: number;

  @IsIn(TIPOS_MOVIMIENTO, { message: MENSAJES_HISTORIAL.tipoInvalido })
  @IsOptional()
  tipo?: TipoMovimiento;

  @IsISO8601({ strict: true }, { message: MENSAJES_HISTORIAL.desdeInvalida })
  @Matches(PATRON_FECHA, { message: MENSAJES_HISTORIAL.desdeFormato })
  @IsString({ message: MENSAJES_HISTORIAL.desdeFormato })
  @IsOptional()
  desde?: string;

  @IsISO8601({ strict: true }, { message: MENSAJES_HISTORIAL.hastaInvalida })
  @Matches(PATRON_FECHA, { message: MENSAJES_HISTORIAL.hastaFormato })
  @IsString({ message: MENSAJES_HISTORIAL.hastaFormato })
  @IsOptional()
  hasta?: string;

  @MaxLength(200, { message: MENSAJES_HISTORIAL.cursorInvalido })
  @IsString({ message: MENSAJES_HISTORIAL.cursorInvalido })
  @IsOptional()
  cursor?: string;

  @Max(100, { message: MENSAJES_HISTORIAL.limiteRango })
  @Min(1, { message: MENSAJES_HISTORIAL.limiteRango })
  @IsInt({ message: MENSAJES_HISTORIAL.limiteRango })
  @Type(aNumero)
  @IsOptional()
  limite?: number;
}
