import { applyDecorators } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsDefined, IsObject, IsString, Matches, ValidateNested } from 'class-validator';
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

export function ReglasCodigoVerificacion() {
  return applyDecorators(
    Matches(/^[0-9]{6}$/, { message: MENSAJE_CODIGO_FORMATO }),
    IsString({ message: MENSAJE_CODIGO_FORMATO }),
  );
}

export class CodigoEmpresaDto {
  @ReglasCodigoEmpresa()
  codigoEmpresa: string;
}

export class RegistroCuentaClienteDto
  extends CodigoEmpresaDto
  implements SolicitudRegistroCuentaCliente
{
  @ReglasCorreo()
  correo: string;
}

export class VerificarRegistroClienteDto
  extends CodigoEmpresaDto
  implements SolicitudVerificarRegistroCliente
{
  @ReglasCorreo()
  correo: string;

  @ReglasCodigoVerificacion()
  codigo: string;

  @ReglasNombre()
  nombre: string;

  @ReglasContrasenaNueva()
  contrasena: string;

  @ValidateNested()
  @Type(function () {
    return AceptacionesDto;
  })
  @IsObject({ message: MENSAJES_CUENTAS_DTO.aceptaciones })
  @IsDefined({ message: MENSAJES_CUENTAS_DTO.aceptaciones })
  aceptaciones: AceptacionesDto;
}
