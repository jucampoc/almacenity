import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { ESTADOS_PEDIDO, type EstadoPedido, type FiltroMisPedidos } from '@almacenity/tipos';
import { MENSAJES_MIS_PEDIDOS } from './mensajes-ventas';

function aNumero() {
  return Number;
}

export class ListarMisPedidosDto implements FiltroMisPedidos {
  @IsIn(ESTADOS_PEDIDO, { message: MENSAJES_MIS_PEDIDOS.estadoInvalido })
  @IsOptional()
  estado?: EstadoPedido;

  @Min(1, { message: MENSAJES_MIS_PEDIDOS.paginaMinima })
  @IsInt({ message: MENSAJES_MIS_PEDIDOS.paginaMinima })
  @Type(aNumero)
  @IsOptional()
  pagina?: number;

  @Max(50, { message: MENSAJES_MIS_PEDIDOS.porPaginaRango })
  @Min(1, { message: MENSAJES_MIS_PEDIDOS.porPaginaRango })
  @IsInt({ message: MENSAJES_MIS_PEDIDOS.porPaginaRango })
  @Type(aNumero)
  @IsOptional()
  porPagina?: number;
}
