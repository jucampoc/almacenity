import { IsDefined, IsIn, IsNumber, IsPositive, IsUUID } from 'class-validator';
import { MEDIOS_PAGO, type MedioPago, type SolicitudRegistrarPago } from '@almacenity/tipos';
import { MENSAJES_PAGO } from './mensajes-finanzas';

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
}
