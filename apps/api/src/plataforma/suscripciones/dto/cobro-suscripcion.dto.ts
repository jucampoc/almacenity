import {
  IsDefined,
  IsInt,
  IsISO8601,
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
  LONGITUD_REFERENCIA_COBRO,
  type SolicitudAnularCobro,
  type SolicitudRegistrarCobro,
} from '@almacenity/tipos';
import { ENTERO_MAXIMO, FORMATO_DIA, MONTO_MAXIMO } from './limites-suscripciones';

export class RegistrarCobroDto implements SolicitudRegistrarCobro {
  @Max(ENTERO_MAXIMO, { message: 'La suscripción no es válida' })
  @Min(1, { message: 'La suscripción no es válida' })
  @IsInt({ message: 'La suscripción no es válida' })
  @IsDefined({ message: 'La suscripción es obligatoria' })
  suscripcionId: number;

  @Matches(FORMATO_DIA, { message: 'El periodo debe tener el formato AAAA-MM-DD' })
  @IsISO8601({ strict: true }, { message: 'El periodo no es válido' })
  @IsDefined({ message: 'El periodo es obligatorio' })
  periodoDesde: string;

  @Max(MONTO_MAXIMO, { message: 'El monto no es válido' })
  @Min(0.01, { message: 'El monto no es válido' })
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'El monto no es válido' })
  @IsDefined({ message: 'El monto es obligatorio' })
  montoCop: number;

  @Matches(FORMATO_DIA, { message: 'La fecha del pago debe tener el formato AAAA-MM-DD' })
  @IsISO8601({ strict: true }, { message: 'La fecha del pago no es válida' })
  @IsDefined({ message: 'La fecha del pago es obligatoria' })
  fechaPago: string;

  @MaxLength(LONGITUD_REFERENCIA_COBRO, {
    message: `La referencia admite máximo ${LONGITUD_REFERENCIA_COBRO} caracteres`,
  })
  @Matches(/\S/, { message: 'La referencia es obligatoria' })
  @IsString({ message: 'La referencia es obligatoria' })
  referencia: string;

  @IsUUID('4', { message: 'La clave de idempotencia debe ser un UUID' })
  @IsDefined({ message: 'La clave de idempotencia es obligatoria' })
  claveIdempotencia: string;
}

export class ConsultaPeriodoCobroDto {
  @Matches(FORMATO_DIA, { message: 'La fecha del pago debe tener el formato AAAA-MM-DD' })
  @IsISO8601({ strict: true }, { message: 'La fecha del pago no es válida' })
  @IsDefined({ message: 'La fecha del pago es obligatoria' })
  fechaPago: string;
}

export class AnularCobroDto implements SolicitudAnularCobro {
  @MaxLength(LONGITUD_MOTIVO_SUSCRIPCION, {
    message: `El motivo admite máximo ${LONGITUD_MOTIVO_SUSCRIPCION} caracteres`,
  })
  @Matches(/\S/, { message: 'El motivo es obligatorio' })
  @IsString({ message: 'El motivo es obligatorio' })
  motivo: string;
}
