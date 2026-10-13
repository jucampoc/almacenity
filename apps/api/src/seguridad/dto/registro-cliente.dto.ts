import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import type { SolicitudRegistroCliente } from '@almacenity/tipos';
import { DatosUsuarioDto } from './datos-usuario.dto';
import { MENSAJES_USUARIO } from './mensajes-usuario';

export class RegistroClienteDto extends DatosUsuarioDto implements SolicitudRegistroCliente {
  @MaxLength(200, { message: MENSAJES_USUARIO.direccionLongitud })
  @IsString({ message: MENSAJES_USUARIO.direccionTexto })
  @IsNotEmpty({ message: MENSAJES_USUARIO.direccionObligatoria })
  direccion: string;
}
