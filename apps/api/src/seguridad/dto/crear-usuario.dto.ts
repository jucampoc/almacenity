import { IsIn, IsNotEmpty, ValidateIf } from 'class-validator';
import { ROLES, type Rol, type SolicitudCrearUsuario } from '@almacenity/tipos';
import { DatosUsuarioDto } from './datos-usuario.dto';
import { MENSAJES_USUARIO } from './mensajes-usuario';
import { ReglasDireccion } from './reglas-datos';

export class CrearUsuarioDto extends DatosUsuarioDto implements SolicitudCrearUsuario {
  @IsIn(ROLES, { message: MENSAJES_USUARIO.rolValido })
  @IsNotEmpty({ message: MENSAJES_USUARIO.rolObligatorio })
  rol: Rol;

  @ReglasDireccion()
  @ValidateIf(function (solicitud: CrearUsuarioDto) {
    return solicitud.rol === 'cliente';
  })
  direccion?: string;
}
