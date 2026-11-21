import { Transform } from 'class-transformer';
import {
  IsDefined,
  IsIn,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { MEDIOS_PAGO, type MedioPago, type SolicitudRegistrarPago } from '@almacenity/tipos';
import { MENSAJES_PAGO } from './mensajes-finanzas';

function recortar({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export class RegistrarPagoDto implements SolicitudRegistrarPago {
  @IsPositive({ message: MENSAJES_PAGO.montoPositivo })
  @IsNumber({ maxDecimalPlaces: 2 }, { message: MENSAJES_PAGO.montoNumero })
  @IsDefined({ message: MENSAJES_PAGO.montoObligatorio })
  monto: number;

  @IsIn(MEDIOS_PAGO, { message: MENSAJES_PAGO.medioValido })
  @IsDefined({ message: MENSAJES_PAGO.medioObligatorio })
  medio: MedioPago;

  @IsUUID('4', { message: MENSAJES_PAGO.claveFormato })
  @IsDefined({ message: MENSAJES_PAGO.claveObligatoria })
  claveIdempotencia: string;

  @MaxLength(500, { message: MENSAJES_PAGO.notaLongitud })
  @IsString({ message: MENSAJES_PAGO.notaTexto })
  @IsOptional()
  @Transform(recortar)
  nota?: string | null;

  @MaxLength(500, { message: MENSAJES_PAGO.motivoLongitud })
  @IsString({ message: MENSAJES_PAGO.motivoTexto })
  @IsOptional()
  @Transform(recortar)
  motivo?: string | null;
}
