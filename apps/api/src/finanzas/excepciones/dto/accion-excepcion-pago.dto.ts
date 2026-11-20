import {
  IsDefined,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  ACCIONES_EXCEPCION_PAGO,
  MEDIOS_PAGO,
  type AccionExcepcionPago,
  type MedioPago,
  type SolicitudAccionExcepcionPago,
} from '@almacenity/tipos';
import { MENSAJES_EXCEPCION } from '../../dto/mensajes-finanzas';

const MAXIMO_ID = 2147483647;
const CON_CONTENIDO = /\S/;

export class AccionExcepcionPagoDto implements SolicitudAccionExcepcionPago {
  @IsIn(ACCIONES_EXCEPCION_PAGO, { message: MENSAJES_EXCEPCION.accionValida })
  @IsDefined({ message: MENSAJES_EXCEPCION.accionObligatoria })
  accion: AccionExcepcionPago;

  @Matches(CON_CONTENIDO, { message: MENSAJES_EXCEPCION.notaObligatoria })
  @MaxLength(500, { message: MENSAJES_EXCEPCION.notaTexto })
  @IsString({ message: MENSAJES_EXCEPCION.notaTexto })
  @IsDefined({ message: MENSAJES_EXCEPCION.notaObligatoria })
  nota: string;

  @IsISO8601({ strict: true, strictSeparator: true }, { message: MENSAJES_EXCEPCION.fechaFormato })
  @IsDefined({ message: MENSAJES_EXCEPCION.fechaObligatoria })
  fechaHecho: string;

  @MaxLength(100, { message: MENSAJES_EXCEPCION.referenciaTexto })
  @IsString({ message: MENSAJES_EXCEPCION.referenciaTexto })
  @IsOptional()
  referencia?: string | null;

  @IsIn(['banco', 'persona'], { message: MENSAJES_EXCEPCION.custodiaDestino })
  @IsOptional()
  custodia?: 'banco' | 'persona';

  @Max(MAXIMO_ID, { message: MENSAJES_EXCEPCION.personaValida })
  @Min(1, { message: MENSAJES_EXCEPCION.personaValida })
  @IsInt({ message: MENSAJES_EXCEPCION.personaValida })
  @IsOptional()
  custodioId?: number;

  @Max(MAXIMO_ID, { message: MENSAJES_EXCEPCION.personaValida })
  @Min(1, { message: MENSAJES_EXCEPCION.personaValida })
  @IsInt({ message: MENSAJES_EXCEPCION.personaValida })
  @IsOptional()
  entregadoPorId?: number;

  @Max(MAXIMO_ID, { message: MENSAJES_EXCEPCION.personaValida })
  @Min(1, { message: MENSAJES_EXCEPCION.personaValida })
  @IsInt({ message: MENSAJES_EXCEPCION.personaValida })
  @IsOptional()
  recibidoPorId?: number;

  @IsIn(MEDIOS_PAGO, { message: MENSAJES_EXCEPCION.medioSalidaValido })
  @IsOptional()
  medioSalida?: MedioPago;

  @Max(MAXIMO_ID, { message: MENSAJES_EXCEPCION.versionValida })
  @Min(1, { message: MENSAJES_EXCEPCION.versionValida })
  @IsInt({ message: MENSAJES_EXCEPCION.versionValida })
  @IsDefined({ message: MENSAJES_EXCEPCION.versionObligatoria })
  versionEsperada: number;

  @IsUUID('4', { message: MENSAJES_EXCEPCION.claveFormato })
  @IsDefined({ message: MENSAJES_EXCEPCION.claveObligatoria })
  claveIdempotencia: string;
}
