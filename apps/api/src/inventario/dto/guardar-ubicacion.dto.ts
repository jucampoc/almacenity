import { Transform } from 'class-transformer';
import { IsDefined, IsInt, IsNotEmpty, IsPositive, IsString, Length, Max } from 'class-validator';
import type { SolicitudGuardarUbicacion } from '@almacenity/tipos';
import { normalizarTextoUbicacion } from '../ubicaciones/ubicaciones';
import { MENSAJES_INVENTARIO } from './mensajes-inventario';

function normalizar({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? normalizarTextoUbicacion(value) : value;
}

export class GuardarUbicacionDto implements SolicitudGuardarUbicacion {
  @Max(2147483647, { message: MENSAJES_INVENTARIO.cuartoIdEntero })
  @IsPositive({ message: MENSAJES_INVENTARIO.cuartoIdEntero })
  @IsInt({ message: MENSAJES_INVENTARIO.cuartoIdEntero })
  @IsDefined({ message: MENSAJES_INVENTARIO.cuartoIdObligatorio })
  cuartoId: number;

  @Length(1, 40, { message: MENSAJES_INVENTARIO.cajaLongitud })
  @IsNotEmpty({ message: MENSAJES_INVENTARIO.cajaObligatoria })
  @IsString({ message: MENSAJES_INVENTARIO.cajaTexto })
  @IsDefined({ message: MENSAJES_INVENTARIO.cajaObligatoria })
  @Transform(normalizar)
  caja: string;
}
