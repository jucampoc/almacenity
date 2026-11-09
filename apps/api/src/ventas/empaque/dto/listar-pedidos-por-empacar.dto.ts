import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import type { FiltroPedidosPorEmpacar } from '@almacenity/tipos';
import { MENSAJES_PAGINACION } from '../../dto/mensajes-ventas';

function aNumero() {
  return Number;
}

export class ListarPedidosPorEmpacarDto implements FiltroPedidosPorEmpacar {
  @Min(1, { message: MENSAJES_PAGINACION.paginaMinima })
  @IsInt({ message: MENSAJES_PAGINACION.paginaMinima })
  @Type(aNumero)
  @IsOptional()
  pagina?: number;

  @Max(50, { message: MENSAJES_PAGINACION.porPaginaRango })
  @Min(1, { message: MENSAJES_PAGINACION.porPaginaRango })
  @IsInt({ message: MENSAJES_PAGINACION.porPaginaRango })
  @Type(aNumero)
  @IsOptional()
  porPagina?: number;
}
