import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsPositive,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import type { FiltroCatalogo } from '@almacenity/tipos';
import { MENSAJES_INVENTARIO } from './mensajes-inventario';

function aNumero() {
  return Number;
}

function convertirBooleano({ value }: { value: unknown }): unknown {
  if (value === 'true') {
    return true;
  }
  if (value === 'false') {
    return false;
  }
  return value;
}

export class ListarCatalogoDto implements FiltroCatalogo {
  @MaxLength(100, { message: MENSAJES_INVENTARIO.busquedaLongitud })
  @IsString({ message: MENSAJES_INVENTARIO.busquedaTexto })
  @IsOptional()
  busqueda?: string;

  @IsPositive({ message: MENSAJES_INVENTARIO.categoriaEntero })
  @IsInt({ message: MENSAJES_INVENTARIO.categoriaEntero })
  @Type(aNumero)
  @IsOptional()
  categoriaId?: number;

  @IsBoolean({ message: MENSAJES_INVENTARIO.soloDisponiblesBooleano })
  @Transform(convertirBooleano)
  @IsOptional()
  soloDisponibles?: boolean;

  @Min(1, { message: MENSAJES_INVENTARIO.paginaMinima })
  @IsInt({ message: MENSAJES_INVENTARIO.paginaMinima })
  @Type(aNumero)
  @IsOptional()
  pagina?: number;

  @Max(48, { message: MENSAJES_INVENTARIO.porPaginaRango })
  @Min(1, { message: MENSAJES_INVENTARIO.porPaginaRango })
  @IsInt({ message: MENSAJES_INVENTARIO.porPaginaRango })
  @Type(aNumero)
  @IsOptional()
  porPagina?: number;
}
