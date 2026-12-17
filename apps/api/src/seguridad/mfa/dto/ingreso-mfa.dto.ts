import type { SolicitudCodigoIngresoMfa } from '@almacenity/tipos';
import { AceptacionesAccesoDto, ReglasAceptacionesAcceso } from '../../cuentas/dto/cuentas.dto';
import { CodigoMfaDto, RespuestaPasskeyDto } from './mfa.dto';

export class CodigoIngresoMfaDto extends CodigoMfaDto implements SolicitudCodigoIngresoMfa {
  @ReglasAceptacionesAcceso()
  aceptaciones?: AceptacionesAccesoDto;
}

export class RespuestaPasskeyIngresoDto extends RespuestaPasskeyDto {
  @ReglasAceptacionesAcceso()
  aceptaciones?: AceptacionesAccesoDto;
}
