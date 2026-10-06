import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import type { SolicitudCrearCategoria } from '@almacenity/tipos';
import { MENSAJES_INVENTARIO } from './mensajes-inventario';

export class CrearCategoriaDto implements SolicitudCrearCategoria {
  @MaxLength(60, { message: MENSAJES_INVENTARIO.categoriaNombreLongitud })
  @IsString({ message: MENSAJES_INVENTARIO.categoriaNombreTexto })
  @IsNotEmpty({ message: MENSAJES_INVENTARIO.categoriaNombreObligatorio })
  nombre: string;
}
