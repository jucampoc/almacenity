import { IsNotEmpty, IsString, Length } from 'class-validator';
import type { SolicitudRestablecerContrasena } from '@almacenity/tipos';
import { MENSAJES_USUARIO } from './mensajes-usuario';

export class RestablecerContrasenaDto implements SolicitudRestablecerContrasena {
  @Length(8, 72, { message: MENSAJES_USUARIO.contrasenaLongitud })
  @IsString({ message: MENSAJES_USUARIO.contrasenaTexto })
  @IsNotEmpty({ message: MENSAJES_USUARIO.contrasenaObligatoria })
  contrasena: string;
}
