import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsPositive, IsString, MaxLength } from 'class-validator';
import type { FiltroUsuarios } from '@almacenity/tipos';
import { MENSAJES_USUARIO } from './mensajes-usuario';

export class ListarUsuariosDto implements FiltroUsuarios {
  @MaxLength(100, { message: MENSAJES_USUARIO.busquedaLongitud })
  @IsString({ message: MENSAJES_USUARIO.busquedaTexto })
  @IsOptional()
  busqueda?: string;

  @IsPositive({ message: MENSAJES_USUARIO.rolIdEntero })
  @IsInt({ message: MENSAJES_USUARIO.rolIdEntero })
  @Type(function () {
    return Number;
  })
  @IsOptional()
  rolId?: number;
}
