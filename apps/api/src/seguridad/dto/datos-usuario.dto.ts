import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';
import { MENSAJES_USUARIO } from './mensajes-usuario';

export class DatosUsuarioDto {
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
}
