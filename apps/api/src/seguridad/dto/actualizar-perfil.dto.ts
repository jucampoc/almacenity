import { IsEmail, IsOptional, IsString, MaxLength, ValidateIf } from 'class-validator';
import type { SolicitudActualizarPerfil } from '@almacenity/tipos';
import { MENSAJES_USUARIO } from './mensajes-usuario';
import { ReglasTelefono } from './reglas-datos';

export class ActualizarPerfilDto implements SolicitudActualizarPerfil {
  @ReglasTelefono()
  @ValidateIf(function (solicitud: ActualizarPerfilDto) {
    return solicitud.telefono !== undefined;
  })
  telefono?: string;

  @MaxLength(150, { message: MENSAJES_USUARIO.correoLongitud })
  @IsEmail({}, { message: MENSAJES_USUARIO.correoFormato })
  @IsString({ message: MENSAJES_USUARIO.correoTexto })
  @IsOptional()
  correo?: string | null;
}
