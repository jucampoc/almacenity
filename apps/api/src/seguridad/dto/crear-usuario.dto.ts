import { IsDefined, IsInt, IsPositive, ValidateIf } from 'class-validator';
import type { SolicitudCrearUsuario } from '@almacenity/tipos';
import { DatosUsuarioDto } from './datos-usuario.dto';
import { MENSAJES_USUARIO } from './mensajes-usuario';
import { ReglasDireccion } from './reglas-datos';

export class CrearUsuarioDto extends DatosUsuarioDto implements SolicitudCrearUsuario {
  @IsPositive({ message: MENSAJES_USUARIO.rolIdEntero })
  @IsInt({ message: MENSAJES_USUARIO.rolIdEntero })
  @IsDefined({ message: MENSAJES_USUARIO.rolObligatorio })
  rolId!: number;

  @ReglasDireccion()
  @ValidateIf(function (solicitud: CrearUsuarioDto) {
    return solicitud.direccion !== undefined;
  })
  direccion?: string;
}
