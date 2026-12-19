import { Matches } from 'class-validator';
import type { SolicitudConfirmarPruebaCorreo } from '@almacenity/tipos';

export class ConfirmarPruebaCorreoDto implements SolicitudConfirmarPruebaCorreo {
  @Matches(/^[0-9A-Fa-f]{12}$/, { message: 'El código tiene 12 letras y números' })
  codigo: string;
}
