import { IsIn, IsNotEmpty, IsString, MaxLength, ValidateIf } from 'class-validator';
import { ROLES, type Rol, type SolicitudCrearUsuario } from '@almacenity/tipos';
import { DatosUsuarioDto } from './datos-usuario.dto';
import { MENSAJES_USUARIO } from './mensajes-usuario';

export class CrearUsuarioDto extends DatosUsuarioDto implements SolicitudCrearUsuario {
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
