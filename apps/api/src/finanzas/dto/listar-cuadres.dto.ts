import { Type } from 'class-transformer';
import { IsInt, IsISO8601, IsOptional, IsPositive, IsString, Matches, Max } from 'class-validator';
import type { FiltroCuadres } from '@almacenity/tipos';
import { ListarFacturasPorCobrarDto } from './listar-facturas-por-cobrar.dto';
import { MENSAJES_LISTAR_CUADRES } from './mensajes-finanzas';

const PATRON_FECHA = /^\d{4}-\d{2}-\d{2}$/;

function aNumero() {
  return Number;
}

export class ListarCuadresDto extends ListarFacturasPorCobrarDto implements FiltroCuadres {
  @Max(2147483647, { message: MENSAJES_LISTAR_CUADRES.repartidorEntero })
  @IsPositive({ message: MENSAJES_LISTAR_CUADRES.repartidorEntero })
  @IsInt({ message: MENSAJES_LISTAR_CUADRES.repartidorEntero })
  @Type(aNumero)
  @IsOptional()
  repartidorId?: number;

  @IsISO8601({ strict: true }, { message: MENSAJES_LISTAR_CUADRES.desdeInvalida })
  @Matches(PATRON_FECHA, { message: MENSAJES_LISTAR_CUADRES.desdeFormato })
  @IsString({ message: MENSAJES_LISTAR_CUADRES.desdeFormato })
  @IsOptional()
  desde?: string;

  @IsISO8601({ strict: true }, { message: MENSAJES_LISTAR_CUADRES.hastaInvalida })
  @Matches(PATRON_FECHA, { message: MENSAJES_LISTAR_CUADRES.hastaFormato })
  @IsString({ message: MENSAJES_LISTAR_CUADRES.hastaFormato })
  @IsOptional()
  hasta?: string;
}
