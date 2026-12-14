import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  Equals,
  IsArray,
  IsDefined,
  IsInt,
  IsNotEmpty,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import type {
  LineaTraspasoCompra,
  SolicitudConsumirTraspaso,
  SolicitudPerfilCompra,
  SolicitudReclamoPerfil,
  SolicitudResultadoCompra,
  SolicitudTraspasoCompra,
} from '@almacenity/tipos';
import { MENSAJES_PEDIDO } from '../../dto/mensajes-ventas';
import {
  ReglasCodigoEmpresa,
  ReglasTelefonoOpcional,
} from '../../../seguridad/cuentas/dto/cuentas.dto';
import { ReglasDireccion, ReglasNombre, ReglasTelefono } from '../../../seguridad/dto/reglas-datos';

export const MENSAJES_COMPRA_DTO = {
  enlace: 'El enlace no es válido.',
  confirmacion: 'Confirma expresamente que reclamas ese perfil',
};

export class LineaTraspasoDto implements LineaTraspasoCompra {
  @Min(1, { message: MENSAJES_PEDIDO.varianteEntero })
  @IsInt({ message: MENSAJES_PEDIDO.varianteEntero })
  @IsDefined({ message: MENSAJES_PEDIDO.varianteObligatoria })
  varianteId: number;

  @Max(10000, { message: MENSAJES_PEDIDO.cantidadMaxima })
  @Min(1, { message: MENSAJES_PEDIDO.cantidadMinima })
  @IsInt({ message: MENSAJES_PEDIDO.cantidadEntero })
  @IsDefined({ message: MENSAJES_PEDIDO.cantidadObligatoria })
  cantidad: number;
}

export class TraspasoCompraDto implements SolicitudTraspasoCompra {
  @ValidateNested({ each: true })
  @Type(function () {
    return LineaTraspasoDto;
  })
  @ArrayMaxSize(50, { message: MENSAJES_PEDIDO.lineasMaximo })
  @ArrayMinSize(1, { message: MENSAJES_PEDIDO.lineasMinimo })
  @IsArray({ message: MENSAJES_PEDIDO.lineasArreglo })
  @IsDefined({ message: MENSAJES_PEDIDO.lineasObligatorias })
  lineas: LineaTraspasoDto[];
}

export class ConsumirTraspasoDto implements SolicitudConsumirTraspaso {
  @ReglasCodigoEmpresa()
  codigoEmpresa: string;

  @MaxLength(100, { message: MENSAJES_COMPRA_DTO.enlace })
  @IsString({ message: MENSAJES_COMPRA_DTO.enlace })
  @IsNotEmpty({ message: MENSAJES_COMPRA_DTO.enlace })
  token: string;
}

export class PerfilCompraDto implements SolicitudPerfilCompra {
  @ReglasNombre()
  nombre: string;

  @ReglasDireccion()
  direccion: string;

  @ReglasTelefonoOpcional()
  telefono?: string;
}

export class ReclamoPerfilDto implements SolicitudReclamoPerfil {
  @ReglasTelefono()
  telefono: string;

  @Equals(true, { message: MENSAJES_COMPRA_DTO.confirmacion })
  confirmo: boolean;
}

export class ResultadoCompraDto implements SolicitudResultadoCompra {
  @MaxLength(100, { message: MENSAJES_COMPRA_DTO.enlace })
  @IsString({ message: MENSAJES_COMPRA_DTO.enlace })
  @IsNotEmpty({ message: MENSAJES_COMPRA_DTO.enlace })
  codigo: string;
}

export class VariantesCompraDto {
  @ReglasCodigoEmpresa()
  codigoEmpresa: string;

  @Min(1, { each: true, message: MENSAJES_PEDIDO.varianteEntero })
  @IsInt({ each: true, message: MENSAJES_PEDIDO.varianteEntero })
  @ArrayMaxSize(100, { message: MENSAJES_PEDIDO.lineasMaximo })
  @ArrayMinSize(1, { message: MENSAJES_PEDIDO.lineasMinimo })
  @IsArray({ message: MENSAJES_PEDIDO.lineasArreglo })
  ids: number[];
}
