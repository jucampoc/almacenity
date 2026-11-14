import { IsOptional, IsString, MaxLength } from 'class-validator';
import type { BusquedaClientesPedidos } from '@almacenity/tipos';
import { MENSAJES_USUARIO } from '../../seguridad/dto/mensajes-usuario';

export class BuscarClientesPedidosDto implements BusquedaClientesPedidos {
  @MaxLength(100, { message: MENSAJES_USUARIO.busquedaLongitud })
  @IsString({ message: MENSAJES_USUARIO.busquedaTexto })
  @IsOptional()
  busqueda?: string;
}
