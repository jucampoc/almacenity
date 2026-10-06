import {
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { ROLES, type Rol, type SolicitudCrearUsuario } from '@almacenity/tipos';
import { MENSAJES_USUARIO } from './mensajes-usuario';

export class CrearUsuarioDto implements SolicitudCrearUsuario {
  @MaxLength(100, { message: MENSAJES_USUARIO.nombreLongitud })
  @IsString({ message: MENSAJES_USUARIO.nombreTexto })
  @IsNotEmpty({ message: MENSAJES_USUARIO.nombreObligatorio })
  nombre: string;

  @Length(7, 15, { message: MENSAJES_USUARIO.telefonoLongitud })
  @Matches(/^\d+$/, { message: MENSAJES_USUARIO.telefonoDigitos })
  @IsString({ message: MENSAJES_USUARIO.telefonoTexto })
  @IsNotEmpty({ message: MENSAJES_USUARIO.telefonoObligatorio })
  telefono: string;

  @MaxLength(150, { message: MENSAJES_USUARIO.correoLongitud })
  @IsEmail({}, { message: MENSAJES_USUARIO.correoFormato })
  @IsString({ message: MENSAJES_USUARIO.correoTexto })
  @IsOptional()
  correo?: string;

  @Length(8, 72, { message: MENSAJES_USUARIO.contrasenaLongitud })
  @IsString({ message: MENSAJES_USUARIO.contrasenaTexto })
  @IsNotEmpty({ message: MENSAJES_USUARIO.contrasenaObligatoria })
  contrasena: string;

  @IsIn(ROLES, { message: MENSAJES_USUARIO.rolValido })
  @IsNotEmpty({ message: MENSAJES_USUARIO.rolObligatorio })
  rol: Rol;

  @MaxLength(200, { message: MENSAJES_USUARIO.direccionLongitud })
  @IsString({ message: MENSAJES_USUARIO.direccionTexto })
  @IsNotEmpty({ message: MENSAJES_USUARIO.direccionObligatoria })
  @ValidateIf(function (solicitud: CrearUsuarioDto) {
    return solicitud.rol === 'cliente';
  })
  direccion?: string;
}
