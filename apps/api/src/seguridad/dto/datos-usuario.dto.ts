import { IsEmail, IsNotEmpty, IsOptional, IsString, Length, MaxLength } from 'class-validator';
import { MENSAJES_USUARIO } from './mensajes-usuario';
import { ReglasNombre, ReglasTelefono } from './reglas-datos';

export class DatosUsuarioDto {
  @ReglasNombre()
  nombre: string;

  @ReglasTelefono()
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
