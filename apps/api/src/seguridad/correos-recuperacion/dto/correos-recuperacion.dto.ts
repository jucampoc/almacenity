import { Type } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import type { SolicitudConfirmarCorreoRecuperacion } from '@almacenity/tipos';
import { ReglasCorreo } from '../../cuentas/dto/cuentas.dto';
import { MENSAJES_USUARIO } from '../../dto/mensajes-usuario';
import { ReautenticacionDto } from '../../mfa/dto/mfa.dto';
import { ReglasCodigoVerificacion } from '../../registro-clientes/dto/registro-clientes.dto';

export const MENSAJE_REEMPLAZA_ID = 'El correo que quieres cambiar no es válido';

export class CorreoRecuperacionDto {
  @ReglasCorreo()
  correo: string;

  @IsPositive({ message: MENSAJE_REEMPLAZA_ID })
  @IsInt({ message: MENSAJE_REEMPLAZA_ID })
  @IsOptional()
  reemplazaId?: number;

  @MaxLength(200, { message: MENSAJES_USUARIO.contrasenaActualTexto })
  @IsString({ message: MENSAJES_USUARIO.contrasenaActualTexto })
  @IsNotEmpty({ message: MENSAJES_USUARIO.contrasenaActualObligatoria })
  contrasena: string;

  @ValidateNested()
  @Type(function () {
    return ReautenticacionDto;
  })
  @IsObject()
  @IsOptional()
  reautenticacion?: ReautenticacionDto;
}

export class ConfirmarCorreoRecuperacionDto implements SolicitudConfirmarCorreoRecuperacion {
  @ReglasCodigoVerificacion()
  codigo: string;
}
