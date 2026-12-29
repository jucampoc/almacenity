import { applyDecorators } from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDefined,
  IsInt,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import type {
  LineaSolicitudPedido,
  SolicitudCrearPedidoCliente,
  SolicitudPedidoNuevo,
} from '@almacenity/tipos';
import { MENSAJES_PEDIDO } from './mensajes-ventas';

export function ReglasCodigoMayorista(): PropertyDecorator {
  return applyDecorators(
    Matches(/^[0-9a-f]{32}$/, { message: MENSAJES_PEDIDO.codigoMayorista }),
    IsOptional(),
  );
}

export class LineaPedidoDto implements LineaSolicitudPedido {
  @IsPositive({ message: MENSAJES_PEDIDO.varianteEntero })
  @IsInt({ message: MENSAJES_PEDIDO.varianteEntero })
  @IsDefined({ message: MENSAJES_PEDIDO.varianteObligatoria })
  varianteId: number;

  @Max(10000, { message: MENSAJES_PEDIDO.cantidadMaxima })
  @Min(1, { message: MENSAJES_PEDIDO.cantidadMinima })
  @IsInt({ message: MENSAJES_PEDIDO.cantidadEntero })
  @IsDefined({ message: MENSAJES_PEDIDO.cantidadObligatoria })
  cantidad: number;

  @Min(0, { message: MENSAJES_PEDIDO.precioMinimo })
  @IsNumber({ maxDecimalPlaces: 2 }, { message: MENSAJES_PEDIDO.precioNumero })
  @IsDefined({ message: MENSAJES_PEDIDO.precioObligatorio })
  precioEsperado: number;
}

export class LineasPedidoDto {
  @ValidateNested({ each: true })
  @Type(function () {
    return LineaPedidoDto;
  })
  @ArrayMaxSize(50, { message: MENSAJES_PEDIDO.lineasMaximo })
  @ArrayMinSize(1, { message: MENSAJES_PEDIDO.lineasMinimo })
  @IsArray({ message: MENSAJES_PEDIDO.lineasArreglo })
  @IsDefined({ message: MENSAJES_PEDIDO.lineasObligatorias })
  lineas: LineaPedidoDto[];

  @MaxLength(500, { message: MENSAJES_PEDIDO.notaLongitud })
  @IsString({ message: MENSAJES_PEDIDO.notaTexto })
  @IsOptional()
  nota?: string;
}

export class PedidoNuevoDto extends LineasPedidoDto implements SolicitudPedidoNuevo {
  @IsUUID('4', { message: MENSAJES_PEDIDO.claveFormato })
  @IsDefined({ message: MENSAJES_PEDIDO.claveObligatoria })
  claveIdempotencia: string;
}

export class CrearPedidoClienteDto extends PedidoNuevoDto implements SolicitudCrearPedidoCliente {
  @ReglasCodigoMayorista()
  codigoMayorista?: string;
}
