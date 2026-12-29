import { applyDecorators } from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  IsDefined,
  IsEmail,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsPositive,
  IsString,
  Matches,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import type {
  AceptacionesAcceso,
  AceptacionesActivacion,
  SolicitudActivarCuenta,
  SolicitudCompletarRestablecimiento,
  SolicitudEnlaceCuenta,
  SolicitudInvitarEmpleado,
  SolicitudInvitarUsuario,
  SolicitudCrearUsuarioConCredenciales,
  FiltroSolicitudesInvitacion,
  SolicitudRestablecimientoPropio,
} from '@almacenity/tipos';
import { MENSAJES_PAGINACION } from '../../../ventas/dto/mensajes-ventas';
import { MENSAJES_USUARIO } from '../../dto/mensajes-usuario';
import { ReglasNombre, ReglasTelefono } from '../../dto/reglas-datos';
import { ReautenticacionDto } from '../../mfa/dto/mfa.dto';

export const MENSAJES_CUENTAS_DTO = {
  codigoEmpresa: 'El código de empresa es obligatorio y no puede tener más de 60 caracteres',
  enlace: 'El enlace no es válido.',
  correoObligatorio: 'El correo es obligatorio',
  correoLongitud: 'El correo no puede tener más de 150 caracteres',
  aceptaciones: 'Debes aceptar los términos y el aviso de tratamiento de datos',
  version: 'La versión del texto aceptado no es válida',
};

export function ReglasCorreo() {
  return applyDecorators(
    IsNotEmpty({ message: MENSAJES_CUENTAS_DTO.correoObligatorio }),
    IsString({ message: MENSAJES_USUARIO.correoTexto }),
    IsEmail({}, { message: MENSAJES_USUARIO.correoFormato }),
    MaxLength(150, { message: MENSAJES_CUENTAS_DTO.correoLongitud }),
  );
}

export function ReglasContrasenaNueva() {
  return applyDecorators(
    IsNotEmpty({ message: MENSAJES_USUARIO.contrasenaObligatoria }),
    IsString({ message: MENSAJES_USUARIO.contrasenaTexto }),
    Length(8, 72, { message: MENSAJES_USUARIO.contrasenaLongitud }),
  );
}

export function ReglasCodigoEmpresa() {
  return applyDecorators(
    IsNotEmpty({ message: MENSAJES_CUENTAS_DTO.codigoEmpresa }),
    IsString({ message: MENSAJES_CUENTAS_DTO.codigoEmpresa }),
    MaxLength(60, { message: MENSAJES_CUENTAS_DTO.codigoEmpresa }),
  );
}

export function ReglasNombreUsuario() {
  return applyDecorators(
    IsString({ message: 'El nombre de usuario debe ser un texto' }),
    IsNotEmpty({ message: 'El nombre de usuario es obligatorio' }),
    MaxLength(40, { message: 'El nombre de usuario no puede tener más de 40 caracteres' }),
    Matches(/^[a-zA-Z0-9][a-zA-Z0-9._-]{2,39}$/, {
      message: 'Usa entre 3 y 40 letras, números, puntos, guiones o guiones bajos',
    }),
  );
}

export function ReglasTelefonoOpcional() {
  return applyDecorators(
    ValidateIf(function (solicitud: { telefono?: unknown }) {
      return solicitud.telefono !== undefined;
    }),
    ReglasTelefono(),
  );
}

export class InvitarEmpleadoDto implements SolicitudInvitarEmpleado {
  @ReglasNombre()
  nombre: string;

  @ReglasCorreo()
  correo: string;

  @ReglasTelefonoOpcional()
  telefono?: string;
}

export class InvitarUsuarioDto extends InvitarEmpleadoDto implements SolicitudInvitarUsuario {
  @IsPositive({ message: MENSAJES_USUARIO.rolIdEntero })
  @IsInt({ message: MENSAJES_USUARIO.rolIdEntero })
  @IsDefined({ message: MENSAJES_USUARIO.rolObligatorio })
  rolId!: number;
}

export class CrearUsuarioConCredencialesDto implements SolicitudCrearUsuarioConCredenciales {
  @ReglasNombre()
  nombre: string;

  @ReglasNombreUsuario()
  nombreUsuario: string;

  @ReglasContrasenaNueva()
  contrasena: string;

  @ValidateIf(function (solicitud: { correo?: unknown }) {
    return solicitud.correo !== undefined;
  })
  @ReglasCorreo()
  correo?: string;

  @ReglasTelefonoOpcional()
  telefono?: string;

  @IsPositive({ message: MENSAJES_USUARIO.rolIdEntero })
  @IsInt({ message: MENSAJES_USUARIO.rolIdEntero })
  @IsDefined({ message: MENSAJES_USUARIO.rolObligatorio })
  rolId: number;
}

function aNumero() {
  return Number;
}

export class ListarSolicitudesInvitacionDto implements FiltroSolicitudesInvitacion {
  @Max(100000, { message: MENSAJES_PAGINACION.paginaMinima })
  @Min(1, { message: MENSAJES_PAGINACION.paginaMinima })
  @IsInt({ message: MENSAJES_PAGINACION.paginaMinima })
  @Type(aNumero)
  @IsOptional()
  pagina?: number;
}

export class EnlaceCuentaDto implements SolicitudEnlaceCuenta {
  @ReglasCodigoEmpresa()
  codigoEmpresa: string;

  @MaxLength(100, { message: MENSAJES_CUENTAS_DTO.enlace })
  @IsString({ message: MENSAJES_CUENTAS_DTO.enlace })
  @IsNotEmpty({ message: MENSAJES_CUENTAS_DTO.enlace })
  token: string;
}

export class AceptacionesDto implements AceptacionesActivacion {
  @MaxLength(100, { message: MENSAJES_CUENTAS_DTO.version })
  @IsString({ message: MENSAJES_CUENTAS_DTO.aceptaciones })
  @IsNotEmpty({ message: MENSAJES_CUENTAS_DTO.aceptaciones })
  terminos: string;

  @MaxLength(100, { message: MENSAJES_CUENTAS_DTO.version })
  @IsString({ message: MENSAJES_CUENTAS_DTO.aceptaciones })
  @IsNotEmpty({ message: MENSAJES_CUENTAS_DTO.aceptaciones })
  avisoTratamiento: string;
}

export class AceptacionesAccesoDto implements AceptacionesAcceso {
  @MaxLength(100, { message: MENSAJES_CUENTAS_DTO.version })
  @IsString({ message: MENSAJES_CUENTAS_DTO.version })
  @IsOptional()
  terminos?: string;

  @MaxLength(100, { message: MENSAJES_CUENTAS_DTO.version })
  @IsString({ message: MENSAJES_CUENTAS_DTO.version })
  @IsOptional()
  avisoTratamiento?: string;
}

export function ReglasAceptacionesAcceso() {
  return applyDecorators(
    IsOptional(),
    IsObject({ message: MENSAJES_CUENTAS_DTO.version }),
    ValidateNested(),
    Type(function () {
      return AceptacionesAccesoDto;
    }),
  );
}

export class ActivarCuentaDto extends EnlaceCuentaDto implements SolicitudActivarCuenta {
  @ReglasNombre()
  nombre: string;

  @ReglasNombreUsuario()
  nombreUsuario: string;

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

export class RestablecimientoPropioDto implements SolicitudRestablecimientoPropio {
  @ReglasCodigoEmpresa()
  codigoEmpresa: string;

  @MaxLength(254, { message: MENSAJES_CUENTAS_DTO.correoLongitud })
  @IsString({ message: MENSAJES_USUARIO.correoTexto })
  @IsNotEmpty({ message: MENSAJES_CUENTAS_DTO.correoObligatorio })
  correo: string;
}

export class CompletarRestablecimientoDto
  extends EnlaceCuentaDto
  implements SolicitudCompletarRestablecimiento
{
  @ReglasContrasenaNueva()
  contrasena: string;
}

export class CambioCorreoDto {
  @ReglasCorreo()
  correoNuevo: string;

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
