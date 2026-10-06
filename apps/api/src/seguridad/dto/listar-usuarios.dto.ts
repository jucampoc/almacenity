import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { ROLES, type FiltroUsuarios, type Rol } from '@almacenity/tipos';
import { MENSAJES_USUARIO } from './mensajes-usuario';

export class ListarUsuariosDto implements FiltroUsuarios {
  @MaxLength(100, { message: MENSAJES_USUARIO.busquedaLongitud })
  @IsString({ message: MENSAJES_USUARIO.busquedaTexto })
  @IsOptional()
  busqueda?: string;

  @IsIn(ROLES, { message: MENSAJES_USUARIO.rolValido })
  @IsOptional()
  rol?: Rol;
}
