import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import {
  ESTADOS_DEVOLUCION,
  type EstadoDevolucion,
  type FiltroDevoluciones,
} from '@almacenity/tipos';
import { MENSAJES_LISTAR_DEVOLUCIONES } from '../../dto/mensajes-ventas';

function aNumero() {
  return Number;
}

export class ListarDevolucionesDto implements FiltroDevoluciones {
  @IsIn(ESTADOS_DEVOLUCION, { message: MENSAJES_LISTAR_DEVOLUCIONES.estadoInvalido })
  @IsOptional()
  estado?: EstadoDevolucion;

  @Min(1, { message: MENSAJES_LISTAR_DEVOLUCIONES.paginaMinima })
  @IsInt({ message: MENSAJES_LISTAR_DEVOLUCIONES.paginaMinima })
  @Type(aNumero)
  @IsOptional()
  pagina?: number;

  @Max(50, { message: MENSAJES_LISTAR_DEVOLUCIONES.porPaginaRango })
  @Min(1, { message: MENSAJES_LISTAR_DEVOLUCIONES.porPaginaRango })
  @IsInt({ message: MENSAJES_LISTAR_DEVOLUCIONES.porPaginaRango })
  @Type(aNumero)
  @IsOptional()
  porPagina?: number;
}
