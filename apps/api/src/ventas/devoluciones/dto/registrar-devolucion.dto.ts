import { Transform } from 'class-transformer';
import {
  IsDefined,
  IsInt,
  IsNotEmpty,
  IsPositive,
  IsString,
  Length,
  Max,
  Min,
} from 'class-validator';
import type { SolicitudRegistrarDevolucion } from '@almacenity/tipos';
import { MENSAJES_REGISTRAR_DEVOLUCION } from '../../dto/mensajes-ventas';

function recortar({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export class RegistrarDevolucionDto implements SolicitudRegistrarDevolucion {
  @IsPositive({ message: MENSAJES_REGISTRAR_DEVOLUCION.lineaEntero })
  @IsInt({ message: MENSAJES_REGISTRAR_DEVOLUCION.lineaEntero })
  @IsDefined({ message: MENSAJES_REGISTRAR_DEVOLUCION.lineaObligatoria })
  pedidoDetalleId: number;

  @Max(10000, { message: MENSAJES_REGISTRAR_DEVOLUCION.cantidadMaxima })
  @Min(1, { message: MENSAJES_REGISTRAR_DEVOLUCION.cantidadMinima })
  @IsInt({ message: MENSAJES_REGISTRAR_DEVOLUCION.cantidadEntero })
  @IsDefined({ message: MENSAJES_REGISTRAR_DEVOLUCION.cantidadObligatoria })
  cantidad: number;

  @Length(3, 500, { message: MENSAJES_REGISTRAR_DEVOLUCION.motivoLongitud })
  @IsString({ message: MENSAJES_REGISTRAR_DEVOLUCION.motivoTexto })
  @IsNotEmpty({ message: MENSAJES_REGISTRAR_DEVOLUCION.motivoObligatorio })
  @Transform(recortar)
  motivo: string;
}
