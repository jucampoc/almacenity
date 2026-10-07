import { Transform } from 'class-transformer';
import { IsDefined, IsNotEmpty, IsString, Length } from 'class-validator';
import type { SolicitudAsignarUbicacion } from '@almacenity/tipos';
import { normalizarTextoUbicacion } from '../ubicaciones/ubicaciones';
import { MENSAJES_INVENTARIO } from './mensajes-inventario';

function normalizar({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? normalizarTextoUbicacion(value) : value;
}

export class AsignarUbicacionDto implements SolicitudAsignarUbicacion {
  @Length(1, 40, { message: MENSAJES_INVENTARIO.cuartoLongitud })
  @IsNotEmpty({ message: MENSAJES_INVENTARIO.cuartoObligatorio })
  @IsString({ message: MENSAJES_INVENTARIO.cuartoTexto })
  @IsDefined({ message: MENSAJES_INVENTARIO.cuartoObligatorio })
  @Transform(normalizar)
  cuarto: string;

  @Length(1, 40, { message: MENSAJES_INVENTARIO.cajaLongitud })
  @IsNotEmpty({ message: MENSAJES_INVENTARIO.cajaObligatoria })
  @IsString({ message: MENSAJES_INVENTARIO.cajaTexto })
  @IsDefined({ message: MENSAJES_INVENTARIO.cajaObligatoria })
  @Transform(normalizar)
  caja: string;
}
