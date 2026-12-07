import { IsEmail, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { MENSAJES_USUARIO } from '../../../seguridad/dto/mensajes-usuario';
import { ReglasNombre } from '../../../seguridad/dto/reglas-datos';

export class InvitarDuenoDto {
  @ReglasNombre()
  nombre: string;

  @MaxLength(150, { message: MENSAJES_USUARIO.correoLongitud })
  @IsEmail({}, { message: MENSAJES_USUARIO.correoFormato })
  @IsString({ message: MENSAJES_USUARIO.correoTexto })
  @IsNotEmpty({ message: MENSAJES_USUARIO.correoFormato })
  correo: string;
}
