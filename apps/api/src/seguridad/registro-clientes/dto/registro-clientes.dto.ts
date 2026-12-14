import { Type } from 'class-transformer';
import {
  IsDefined,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import type {
  SolicitudRegistroCuentaCliente,
  SolicitudVerificarRegistroCliente,
} from '@almacenity/tipos';
import { ReglasNombre } from '../../dto/reglas-datos';
import {
  AceptacionesDto,
  MENSAJES_CUENTAS_DTO,
  ReglasCodigoEmpresa,
  ReglasContrasenaNueva,
  ReglasCorreo,
} from '../../cuentas/dto/cuentas.dto';

export const MENSAJE_CODIGO_FORMATO = 'El código tiene 6 dígitos';

export class CodigoEmpresaDto {
  @ReglasCodigoEmpresa()
  codigoEmpresa: string;
}

export class RegistroCuentaClienteDto
  extends CodigoEmpresaDto
  implements SolicitudRegistroCuentaCliente
{
  @ReglasNombre()
  nombre: string;

  @ReglasCorreo()
  correo: string;

  @ReglasContrasenaNueva()
  contrasena: string;
}

export class VerificarRegistroClienteDto
  extends CodigoEmpresaDto
  implements SolicitudVerificarRegistroCliente
{
  @ReglasCorreo()
  correo: string;

  @ReglasContrasenaNueva()
  contrasena: string;

  @Matches(/^[0-9]{6}$/, { message: MENSAJE_CODIGO_FORMATO })
  @IsString({ message: MENSAJE_CODIGO_FORMATO })
  codigo: string;

  @ValidateNested()
  @Type(function () {
    return AceptacionesDto;
  })
  @IsObject({ message: MENSAJES_CUENTAS_DTO.aceptaciones })
  @IsDefined({ message: MENSAJES_CUENTAS_DTO.aceptaciones })
  aceptaciones: AceptacionesDto;

  @MaxLength(100, { message: MENSAJES_CUENTAS_DTO.version })
  @IsString({ message: MENSAJES_CUENTAS_DTO.version })
  @IsOptional()
  promociones?: string;
}
