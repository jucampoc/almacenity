import { Transform } from 'class-transformer';
import {
  IsDefined,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  MaxLength,
} from 'class-validator';
import type { SolicitudCancelarPedido } from '@almacenity/tipos';
import { MENSAJES_EDICION } from './mensajes-ventas';

function recortar({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

class VersionCancelacionDto {
  @IsISO8601({ strict: true }, { message: MENSAJES_EDICION.versionFormato })
  @IsDefined({ message: MENSAJES_EDICION.versionObligatoria })
  versionEsperada: string;
}

export class CancelarMiPedidoDto extends VersionCancelacionDto implements SolicitudCancelarPedido {
  @MaxLength(300, { message: MENSAJES_EDICION.motivoMaximo })
  @IsString({ message: MENSAJES_EDICION.motivoTexto })
  @IsOptional()
  @Transform(recortar)
  motivo?: string;
}

export class CancelarPedidoDto extends VersionCancelacionDto implements SolicitudCancelarPedido {
  @Length(3, 300, { message: MENSAJES_EDICION.motivoLongitud })
  @IsString({ message: MENSAJES_EDICION.motivoTexto })
  @IsNotEmpty({ message: MENSAJES_EDICION.motivoObligatorio })
  @Transform(recortar)
  motivo: string;
}
