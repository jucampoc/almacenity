import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsPositive, IsString, MaxLength } from 'class-validator';
import type { FiltroAlertas } from '@almacenity/tipos';
import { MENSAJES_INVENTARIO } from './mensajes-inventario';

export class ListarAlertasDto implements FiltroAlertas {
  @IsPositive({ message: MENSAJES_INVENTARIO.categoriaEntero })
  @IsInt({ message: MENSAJES_INVENTARIO.categoriaEntero })
  @Type(function () {
    return Number;
  })
  @IsOptional()
  categoriaId?: number;

  @MaxLength(100, { message: MENSAJES_INVENTARIO.busquedaLongitud })
  @IsString({ message: MENSAJES_INVENTARIO.busquedaTexto })
  @IsOptional()
  busqueda?: string;
}
