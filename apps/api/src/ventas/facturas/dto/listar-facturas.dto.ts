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
  Min,
} from 'class-validator';
import { ESTADOS_FACTURA, type EstadoFactura, type FiltroFacturas } from '@almacenity/tipos';
import { MENSAJES_LISTAR_FACTURAS } from '../../dto/mensajes-ventas';

const PATRON_FECHA = /^\d{4}-\d{2}-\d{2}$/;

function aNumero() {
  return Number;
}

export class ListarFacturasDto implements FiltroFacturas {
  @IsIn(ESTADOS_FACTURA, { message: MENSAJES_LISTAR_FACTURAS.estadoInvalido })
  @IsOptional()
  estado?: EstadoFactura;

  @IsPositive({ message: MENSAJES_LISTAR_FACTURAS.clienteEntero })
  @IsInt({ message: MENSAJES_LISTAR_FACTURAS.clienteEntero })
  @Type(aNumero)
  @IsOptional()
  clienteId?: number;

  @IsISO8601({ strict: true }, { message: MENSAJES_LISTAR_FACTURAS.desdeInvalida })
  @Matches(PATRON_FECHA, { message: MENSAJES_LISTAR_FACTURAS.desdeFormato })
  @IsString({ message: MENSAJES_LISTAR_FACTURAS.desdeFormato })
  @IsOptional()
  desde?: string;

  @IsISO8601({ strict: true }, { message: MENSAJES_LISTAR_FACTURAS.hastaInvalida })
  @Matches(PATRON_FECHA, { message: MENSAJES_LISTAR_FACTURAS.hastaFormato })
  @IsString({ message: MENSAJES_LISTAR_FACTURAS.hastaFormato })
  @IsOptional()
  hasta?: string;

  @Min(1, { message: MENSAJES_LISTAR_FACTURAS.paginaMinima })
  @IsInt({ message: MENSAJES_LISTAR_FACTURAS.paginaMinima })
  @Type(aNumero)
  @IsOptional()
  pagina?: number;

  @Max(50, { message: MENSAJES_LISTAR_FACTURAS.porPaginaRango })
  @Min(1, { message: MENSAJES_LISTAR_FACTURAS.porPaginaRango })
  @IsInt({ message: MENSAJES_LISTAR_FACTURAS.porPaginaRango })
  @Type(aNumero)
  @IsOptional()
  porPagina?: number;
}
