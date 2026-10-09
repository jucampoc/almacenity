import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
} from 'class-validator';
import type { SolicitudActualizarProducto } from '@almacenity/tipos';
import { MENSAJES_INVENTARIO } from './mensajes-inventario';

export class ActualizarProductoDto implements SolicitudActualizarProducto {
  @MaxLength(150, { message: MENSAJES_INVENTARIO.nombreLongitud })
  @IsString({ message: MENSAJES_INVENTARIO.nombreTexto })
  @IsNotEmpty({ message: MENSAJES_INVENTARIO.nombreObligatorio })
  @IsOptional()
  nombre?: string;

  @MaxLength(1000, { message: MENSAJES_INVENTARIO.descripcionLongitud })
  @IsString({ message: MENSAJES_INVENTARIO.descripcionTexto })
  @IsOptional()
  descripcion?: string | null;

  @IsPositive({ message: MENSAJES_INVENTARIO.categoriaEntero })
  @IsInt({ message: MENSAJES_INVENTARIO.categoriaEntero })
  @IsOptional()
  categoriaId?: number;

  @IsBoolean({ message: MENSAJES_INVENTARIO.activoBooleano })
  @IsOptional()
  activo?: boolean;
}
