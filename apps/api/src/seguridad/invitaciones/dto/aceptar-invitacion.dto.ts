import type { SolicitudAceptarInvitacion } from '@almacenity/tipos';
import { IsNotEmpty, IsString, Length, MaxLength } from 'class-validator';
import { MENSAJES_USUARIO } from '../../dto/mensajes-usuario';
import { ReglasNombre, ReglasTelefono } from '../../dto/reglas-datos';

export class AceptarInvitacionDto implements SolicitudAceptarInvitacion {
  @MaxLength(100, { message: 'El enlace de invitación no es válido.' })
  @IsString({ message: 'El enlace de invitación no es válido.' })
  @IsNotEmpty({ message: 'El enlace de invitación no es válido.' })
  token: string;

  @ReglasNombre()
  nombre: string;

  @ReglasTelefono()
  telefono: string;

  @Length(8, 72, { message: MENSAJES_USUARIO.contrasenaLongitud })
  @IsString({ message: MENSAJES_USUARIO.contrasenaTexto })
  @IsNotEmpty({ message: MENSAJES_USUARIO.contrasenaObligatoria })
  contrasena: string;
}
