import { Transform } from 'class-transformer';
import type { SolicitudCrearCliente } from '@almacenity/tipos';
import { ReglasDireccion, ReglasNombre, ReglasTelefono } from '../../../seguridad/dto/reglas-datos';

const SEPARADORES_TELEFONO = /[\s()+.-]/g;

export function limpiarTelefono({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.replace(SEPARADORES_TELEFONO, '') : value;
}

export class CrearClienteDto implements SolicitudCrearCliente {
  @ReglasNombre()
  nombre: string;

  @ReglasTelefono()
  @Transform(limpiarTelefono)
  telefono: string;

  @ReglasDireccion()
  direccion: string;
}
