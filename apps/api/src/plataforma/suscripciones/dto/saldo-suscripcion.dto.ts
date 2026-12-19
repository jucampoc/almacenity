import {
  IsDefined,
  IsIn,
  IsNumber,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  LONGITUD_MOTIVO_SUSCRIPCION,
  SENTIDOS_SALDO,
  type SentidoSaldo,
  type SolicitudAnularSaldo,
  type SolicitudLiquidarSaldo,
  type SolicitudRegistrarSaldo,
} from '@almacenity/tipos';
import { MONTO_MAXIMO } from './limites-suscripciones';

export class AnularSaldoDto implements SolicitudAnularSaldo, SolicitudLiquidarSaldo {
  @MaxLength(LONGITUD_MOTIVO_SUSCRIPCION, {
    message: `El motivo admite máximo ${LONGITUD_MOTIVO_SUSCRIPCION} caracteres`,
  })
  @Matches(/\S/, { message: 'El motivo es obligatorio' })
  @IsString({ message: 'El motivo es obligatorio' })
  motivo: string;
}

export class RegistrarSaldoDto extends AnularSaldoDto implements SolicitudRegistrarSaldo {
  @IsIn(SENTIDOS_SALDO, { message: 'Indica si el saldo es a favor o a cargo de la empresa' })
  sentido: SentidoSaldo;

  @Max(MONTO_MAXIMO, { message: 'El monto no es válido' })
  @Min(0.01, { message: 'El monto no es válido' })
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'El monto no es válido' })
  @IsDefined({ message: 'El monto es obligatorio' })
  montoCop: number;

  @IsUUID('4', { message: 'La clave de idempotencia debe ser un UUID' })
  @IsDefined({ message: 'La clave de idempotencia es obligatoria' })
  claveIdempotencia: string;
}
