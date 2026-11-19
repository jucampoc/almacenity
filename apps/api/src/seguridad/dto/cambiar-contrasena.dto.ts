import { IsNotEmpty, IsString, Length } from 'class-validator';
import type { SolicitudCambiarContrasena } from '@almacenity/tipos';
import { MENSAJES_USUARIO } from './mensajes-usuario';

export class CambiarContrasenaDto implements SolicitudCambiarContrasena {
  @IsString({ message: MENSAJES_USUARIO.contrasenaActualTexto })
  @IsNotEmpty({ message: MENSAJES_USUARIO.contrasenaActualObligatoria })
  contrasenaActual: string;

  @Length(8, 72, { message: MENSAJES_USUARIO.contrasenaNuevaLongitud })
  @IsString({ message: MENSAJES_USUARIO.contrasenaNuevaTexto })
  @IsNotEmpty({ message: MENSAJES_USUARIO.contrasenaNuevaObligatoria })
  contrasenaNueva: string;
}
