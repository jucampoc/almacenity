import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  Equals,
  IsArray,
  IsDefined,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import type {
  LineaTraspasoCompra,
  SolicitudConfirmarReclamo,
  SolicitudConfirmarSeparacion,
  SolicitudConsumirTraspaso,
  SolicitudPerfilCompra,
  SolicitudReclamoPerfil,
  SolicitudReclamoPorCorreo,
  SolicitudResultadoCompra,
  SolicitudTraspasoCompra,
} from '@almacenity/tipos';
import { ReglasCodigoMayorista } from '../../dto/crear-pedido-cliente.dto';
import { MENSAJES_PEDIDO } from '../../dto/mensajes-ventas';
import {
  MENSAJES_CUENTAS_DTO,
  ReglasCodigoEmpresa,
  ReglasCorreo,
  ReglasTelefonoOpcional,
} from '../../../seguridad/cuentas/dto/cuentas.dto';
import { ReautenticacionDto } from '../../../seguridad/mfa/dto/mfa.dto';
import { ReglasCodigoVerificacion } from '../../../seguridad/registro-clientes/dto/registro-clientes.dto';
import { MENSAJES_USUARIO } from '../../../seguridad/dto/mensajes-usuario';
import { ReglasDireccion, ReglasNombre, ReglasTelefono } from '../../../seguridad/dto/reglas-datos';

export const MENSAJES_COMPRA_DTO = {
  enlace: 'El enlace no es válido.',
  confirmacion: 'Confirma expresamente que reclamas ese perfil',
  separacion: 'Confirma expresamente que quieres separar el perfil de tu cuenta',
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

  @ReglasCodigoMayorista()
  codigoMayorista?: string;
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

  @ReglasCorreo()
  @IsOptional()
  correoContacto?: string | null;

  @MaxLength(100, { message: MENSAJES_CUENTAS_DTO.version })
  @IsString({ message: MENSAJES_CUENTAS_DTO.version })
  @IsOptional()
  promociones?: string;
}

export class ReclamoPerfilDto implements SolicitudReclamoPerfil {
  @ReglasTelefono()
  telefono: string;

  @Equals(true, { message: MENSAJES_COMPRA_DTO.confirmacion })
  confirmo: boolean;
}

export class ReclamoPorCorreoDto implements SolicitudReclamoPorCorreo {
  @ReglasCorreo()
  correo: string;

  @Equals(true, { message: MENSAJES_COMPRA_DTO.confirmacion })
  confirmo: boolean;
}

export class ConfirmarReclamoDto implements SolicitudConfirmarReclamo {
  @ReglasCorreo()
  correo: string;

  @ReglasCodigoVerificacion()
  codigo: string;
}

export class RetirarSeparacionDto {
  @MaxLength(200, { message: MENSAJES_USUARIO.contrasenaActualTexto })
  @IsString({ message: MENSAJES_USUARIO.contrasenaActualTexto })
  @IsNotEmpty({ message: MENSAJES_USUARIO.contrasenaActualObligatoria })
  contrasena: string;

  @ValidateNested()
  @Type(function () {
    return ReautenticacionDto;
  })
  @IsObject()
  @IsOptional()
  reautenticacion?: ReautenticacionDto;
}

export class SeparacionPerfilDto extends RetirarSeparacionDto {
  @Equals(true, { message: MENSAJES_COMPRA_DTO.separacion })
  confirmo: boolean;
}

export class ConfirmarSeparacionDto implements SolicitudConfirmarSeparacion {
  @ReglasCodigoVerificacion()
  codigo: string;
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

  @ReglasCodigoMayorista()
  codigoMayorista?: string;
}
