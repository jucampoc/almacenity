import { Transform } from 'class-transformer';
import { IsDefined, IsNotEmpty, IsString, Length } from 'class-validator';
import type { SolicitudGuardarCuarto } from '@almacenity/tipos';
import { normalizarTextoUbicacion } from '../ubicaciones/ubicaciones';
import { MENSAJES_INVENTARIO } from './mensajes-inventario';

function normalizar({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? normalizarTextoUbicacion(value) : value;
}

export class GuardarCuartoDto implements SolicitudGuardarCuarto {
  @Length(1, 40, { message: MENSAJES_INVENTARIO.nombreCuartoLongitud })
  @IsNotEmpty({ message: MENSAJES_INVENTARIO.nombreCuartoObligatorio })
  @IsString({ message: MENSAJES_INVENTARIO.nombreCuartoTexto })
  @IsDefined({ message: MENSAJES_INVENTARIO.nombreCuartoObligatorio })
  @Transform(normalizar)
  nombre: string;
}
