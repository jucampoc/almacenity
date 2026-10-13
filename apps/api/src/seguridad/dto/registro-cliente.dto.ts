import type { SolicitudRegistroCliente } from '@almacenity/tipos';
import { DatosUsuarioDto } from './datos-usuario.dto';
import { ReglasDireccion } from './reglas-datos';

export class RegistroClienteDto extends DatosUsuarioDto implements SolicitudRegistroCliente {
  @ReglasDireccion()
  direccion: string;
}
