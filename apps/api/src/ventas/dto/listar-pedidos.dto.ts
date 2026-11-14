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
import { ESTADOS_PEDIDO, type EstadoPedido, type FiltroPedidosEmpleado } from '@almacenity/tipos';
import { MENSAJES_LISTAR_PEDIDOS } from './mensajes-ventas';

const PATRON_FECHA = /^\d{4}-\d{2}-\d{2}$/;

function aNumero() {
  return Number;
}

export class ListarPedidosDto implements FiltroPedidosEmpleado {
  @IsIn(ESTADOS_PEDIDO, { message: MENSAJES_LISTAR_PEDIDOS.estadoInvalido })
  @IsOptional()
  estado?: EstadoPedido;

  @IsPositive({ message: MENSAJES_LISTAR_PEDIDOS.clienteEntero })
  @IsInt({ message: MENSAJES_LISTAR_PEDIDOS.clienteEntero })
  @Type(aNumero)
  @IsOptional()
  clienteId?: number;

  @IsISO8601({ strict: true }, { message: MENSAJES_LISTAR_PEDIDOS.desdeInvalida })
  @Matches(PATRON_FECHA, { message: MENSAJES_LISTAR_PEDIDOS.desdeFormato })
  @IsString({ message: MENSAJES_LISTAR_PEDIDOS.desdeFormato })
  @IsOptional()
  desde?: string;

  @IsISO8601({ strict: true }, { message: MENSAJES_LISTAR_PEDIDOS.hastaInvalida })
  @Matches(PATRON_FECHA, { message: MENSAJES_LISTAR_PEDIDOS.hastaFormato })
  @IsString({ message: MENSAJES_LISTAR_PEDIDOS.hastaFormato })
  @IsOptional()
  hasta?: string;

  @Min(1, { message: MENSAJES_LISTAR_PEDIDOS.paginaMinima })
  @IsInt({ message: MENSAJES_LISTAR_PEDIDOS.paginaMinima })
  @Type(aNumero)
  @IsOptional()
  pagina?: number;

  @Max(50, { message: MENSAJES_LISTAR_PEDIDOS.porPaginaRango })
  @Min(1, { message: MENSAJES_LISTAR_PEDIDOS.porPaginaRango })
  @IsInt({ message: MENSAJES_LISTAR_PEDIDOS.porPaginaRango })
  @Type(aNumero)
  @IsOptional()
  porPagina?: number;
}
