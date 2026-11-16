import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import type { FiltroPedidosParaDevolucion } from '@almacenity/tipos';
import { MENSAJES_USUARIO } from '../../../seguridad/dto/mensajes-usuario';
import { MENSAJES_PAGINACION } from '../../dto/mensajes-ventas';

function aNumero() {
  return Number;
}

export class BuscarPedidosDevolucionDto implements FiltroPedidosParaDevolucion {
  @MaxLength(100, { message: MENSAJES_USUARIO.busquedaLongitud })
  @IsString({ message: MENSAJES_USUARIO.busquedaTexto })
  @IsOptional()
  busqueda?: string;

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
