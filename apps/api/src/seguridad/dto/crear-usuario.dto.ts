import { IsIn, IsInt, IsOptional, IsPositive, ValidateIf } from 'class-validator';
import { ROLES, type Rol, type SolicitudCrearUsuario } from '@almacenity/tipos';
import { DatosUsuarioDto } from './datos-usuario.dto';
import { MENSAJES_USUARIO } from './mensajes-usuario';
import { ReglasDireccion } from './reglas-datos';

export class CrearUsuarioDto extends DatosUsuarioDto implements SolicitudCrearUsuario {
  @IsIn(ROLES, { message: MENSAJES_USUARIO.rolValido })
  @IsOptional()
  rol?: Rol;

  @IsPositive({ message: MENSAJES_USUARIO.rolIdEntero })
  @IsInt({ message: MENSAJES_USUARIO.rolIdEntero })
  @IsOptional()
  rolId?: number;

  @ReglasDireccion()
  @ValidateIf(function (solicitud: CrearUsuarioDto) {
    return solicitud.rol === 'cliente' || solicitud.direccion !== undefined;
  })
  direccion?: string;
}
