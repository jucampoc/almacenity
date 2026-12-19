import {
  IsDefined,
  IsInt,
  IsISO8601,
  IsNumber,
  Matches,
  Max,
  MaxLength,
  Min,
  IsString,
} from 'class-validator';
import {
  LONGITUD_MOTIVO_SUSCRIPCION,
  type SolicitudReemplazarSuscripcion,
  type SolicitudRegistrarSuscripcion,
  type SolicitudTerminarSuscripcion,
} from '@almacenity/tipos';
import { ENTERO_MAXIMO, FORMATO_DIA, MONTO_MAXIMO } from './limites-suscripciones';

export class RegistrarSuscripcionDto implements SolicitudRegistrarSuscripcion {
  @Max(ENTERO_MAXIMO, { message: 'El plan no es válido' })
  @Min(1, { message: 'El plan no es válido' })
  @IsInt({ message: 'El plan no es válido' })
  @IsDefined({ message: 'El plan es obligatorio' })
  planId: number;

  @Matches(FORMATO_DIA, { message: 'La fecha de contratación debe tener el formato AAAA-MM-DD' })
  @IsISO8601({ strict: true }, { message: 'La fecha de contratación no es válida' })
  @IsDefined({ message: 'La fecha de contratación es obligatoria' })
  contratadaEl: string;

  @Max(MONTO_MAXIMO, { message: 'El precio no es válido' })
  @Min(0.01, { message: 'El precio no es válido' })
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'El precio no es válido' })
  @IsDefined({ message: 'El precio es obligatorio' })
  precioEsperado: number;
}

export class ReemplazarSuscripcionDto
  extends RegistrarSuscripcionDto
  implements SolicitudReemplazarSuscripcion
{
  @Max(ENTERO_MAXIMO, { message: 'La suscripción no es válida' })
  @Min(1, { message: 'La suscripción no es válida' })
  @IsInt({ message: 'La suscripción no es válida' })
  @IsDefined({ message: 'La suscripción es obligatoria' })
  suscripcionId: number;

  @MaxLength(LONGITUD_MOTIVO_SUSCRIPCION, {
    message: `El motivo admite máximo ${LONGITUD_MOTIVO_SUSCRIPCION} caracteres`,
  })
  @Matches(/\S/, { message: 'El motivo es obligatorio' })
  @IsString({ message: 'El motivo es obligatorio' })
  motivo: string;
}

export class TerminarSuscripcionDto implements SolicitudTerminarSuscripcion {
  @Max(ENTERO_MAXIMO, { message: 'La suscripción no es válida' })
  @Min(1, { message: 'La suscripción no es válida' })
  @IsInt({ message: 'La suscripción no es válida' })
  @IsDefined({ message: 'La suscripción es obligatoria' })
  suscripcionId: number;

  @Matches(FORMATO_DIA, { message: 'La fecha efectiva debe tener el formato AAAA-MM-DD' })
  @IsISO8601({ strict: true }, { message: 'La fecha efectiva no es válida' })
  @IsDefined({ message: 'La fecha efectiva es obligatoria' })
  fechaEfectiva: string;

  @MaxLength(LONGITUD_MOTIVO_SUSCRIPCION, {
    message: `El motivo admite máximo ${LONGITUD_MOTIVO_SUSCRIPCION} caracteres`,
  })
  @Matches(/\S/, { message: 'El motivo es obligatorio' })
  @IsString({ message: 'El motivo es obligatorio' })
  motivo: string;
}
