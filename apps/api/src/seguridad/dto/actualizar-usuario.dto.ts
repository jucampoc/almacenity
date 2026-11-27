import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
} from 'class-validator';
import { ROLES, type Rol, type SolicitudActualizarUsuario } from '@almacenity/tipos';
import { MENSAJES_USUARIO } from './mensajes-usuario';

export class ActualizarUsuarioDto implements SolicitudActualizarUsuario {
  @MaxLength(100, { message: MENSAJES_USUARIO.nombreLongitud })
  @IsString({ message: MENSAJES_USUARIO.nombreTexto })
  @IsNotEmpty({ message: MENSAJES_USUARIO.nombreObligatorio })
  @IsOptional()
  nombre?: string;

  @MaxLength(150, { message: MENSAJES_USUARIO.correoLongitud })
  @IsEmail({}, { message: MENSAJES_USUARIO.correoFormato })
  @IsString({ message: MENSAJES_USUARIO.correoTexto })
  @IsOptional()
  correo?: string | null;

  @IsIn(ROLES, { message: MENSAJES_USUARIO.rolValido })
  @IsOptional()
  rol?: Rol;

  @IsPositive({ message: MENSAJES_USUARIO.rolIdEntero })
  @IsInt({ message: MENSAJES_USUARIO.rolIdEntero })
  @IsOptional()
  rolId?: number;

  @IsBoolean({ message: MENSAJES_USUARIO.activoBooleano })
  @IsOptional()
  activo?: boolean;
}
