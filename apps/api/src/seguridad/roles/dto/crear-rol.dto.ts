import { ArrayMaxSize, IsArray, IsDefined, IsString, MaxLength } from 'class-validator';
import type { SolicitudCrearRol } from '@almacenity/tipos';
import { MENSAJES_ROL } from './mensajes-rol';

export class CrearRolDto implements SolicitudCrearRol {
  @MaxLength(60, { message: MENSAJES_ROL.nombreLongitud })
  @IsString({ message: MENSAJES_ROL.nombreTexto })
  @IsDefined({ message: MENSAJES_ROL.nombreObligatorio })
  nombre: string;

  @MaxLength(60, { each: true, message: MENSAJES_ROL.permisoTexto })
  @IsString({ each: true, message: MENSAJES_ROL.permisoTexto })
  @ArrayMaxSize(100, { message: MENSAJES_ROL.permisosCantidad })
  @IsArray({ message: MENSAJES_ROL.permisosLista })
  @IsDefined({ message: MENSAJES_ROL.permisosObligatorios })
  permisos: string[];
}
