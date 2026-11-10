import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, Length } from 'class-validator';
import type { SolicitudAnularFactura } from '@almacenity/tipos';
import { MENSAJES_ANULACION } from '../../dto/mensajes-ventas';

function recortar({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export class AnularFacturaDto implements SolicitudAnularFactura {
  @Length(3, 300, { message: MENSAJES_ANULACION.motivoLongitud })
  @IsString({ message: MENSAJES_ANULACION.motivoTexto })
  @IsNotEmpty({ message: MENSAJES_ANULACION.motivoObligatorio })
  @Transform(recortar)
  motivo: string;
}
