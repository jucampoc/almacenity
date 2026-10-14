import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import type { FiltroHistorialPermisos } from '@almacenity/tipos';
import { MENSAJES_HISTORIAL_PERMISOS } from '../../dto/mensajes-usuario';

function aNumero() {
  return Number;
}

export class ListarHistorialPermisosDto implements FiltroHistorialPermisos {
  @Min(1, { message: MENSAJES_HISTORIAL_PERMISOS.paginaMinima })
  @IsInt({ message: MENSAJES_HISTORIAL_PERMISOS.paginaMinima })
  @Type(aNumero)
  @IsOptional()
  pagina?: number;

  @Max(50, { message: MENSAJES_HISTORIAL_PERMISOS.porPaginaRango })
  @Min(1, { message: MENSAJES_HISTORIAL_PERMISOS.porPaginaRango })
  @IsInt({ message: MENSAJES_HISTORIAL_PERMISOS.porPaginaRango })
  @Type(aNumero)
  @IsOptional()
  porPagina?: number;
}
