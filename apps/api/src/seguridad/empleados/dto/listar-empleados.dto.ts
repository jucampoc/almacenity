import { IsOptional, IsString, MaxLength } from 'class-validator';
import type { FiltroEmpleados } from '@almacenity/tipos';
import { MENSAJES_USUARIO } from '../../dto/mensajes-usuario';

export class ListarEmpleadosDto implements FiltroEmpleados {
  @MaxLength(100, { message: MENSAJES_USUARIO.busquedaLongitud })
  @IsString({ message: MENSAJES_USUARIO.busquedaTexto })
  @IsOptional()
  busqueda?: string;
}
