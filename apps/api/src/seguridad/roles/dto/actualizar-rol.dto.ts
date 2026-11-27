import {
  ArrayMaxSize,
  IsArray,
  IsDefined,
  IsISO8601,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import type { SolicitudActualizarRol } from '@almacenity/tipos';
import { MENSAJES_ROL } from './mensajes-rol';

export class ActualizarRolDto implements SolicitudActualizarRol {
  @MaxLength(60, { message: MENSAJES_ROL.nombreLongitud })
  @IsString({ message: MENSAJES_ROL.nombreTexto })
  @IsOptional()
  nombre?: string;

  @MaxLength(60, { each: true, message: MENSAJES_ROL.permisoTexto })
  @IsString({ each: true, message: MENSAJES_ROL.permisoTexto })
  @ArrayMaxSize(100, { message: MENSAJES_ROL.permisosCantidad })
  @IsArray({ message: MENSAJES_ROL.permisosLista })
  @IsOptional()
  permisos?: string[];

  @IsISO8601({ strict: true }, { message: MENSAJES_ROL.versionFormato })
  @IsDefined({ message: MENSAJES_ROL.versionObligatoria })
  versionEsperada: string;
}
