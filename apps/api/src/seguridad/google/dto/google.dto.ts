import { Type } from 'class-transformer';
import {
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import type {
  SolicitudCompletarEntradaGoogle,
  SolicitudCompletarVinculoGoogle,
  SolicitudEntradaGoogle,
} from '@almacenity/tipos';
import {
  AceptacionesAccesoDto,
  ReglasAceptacionesAcceso,
  ReglasCodigoEmpresa,
} from '../../cuentas/dto/cuentas.dto';
import { MENSAJES_USUARIO } from '../../dto/mensajes-usuario';
import { ReautenticacionDto } from '../../mfa/dto/mfa.dto';
import { FORMATO_INTENTO_GOOGLE } from '../reglas-google';

const MENSAJE_INTENTO = 'El ingreso con Google no es válido. Empieza de nuevo.';

export class EntradaGoogleDto implements SolicitudEntradaGoogle {
  @ReglasCodigoEmpresa()
  codigoEmpresa: string;
}

export class CompletarVinculoGoogleDto implements SolicitudCompletarVinculoGoogle {
  @Matches(FORMATO_INTENTO_GOOGLE, { message: MENSAJE_INTENTO })
  intento: string;
}

export class CompletarEntradaGoogleDto
  extends CompletarVinculoGoogleDto
  implements SolicitudCompletarEntradaGoogle
{
  @ReglasCodigoEmpresa()
  codigoEmpresa: string;

  @ReglasAceptacionesAcceso()
  aceptaciones?: AceptacionesAccesoDto;
}

export class VinculoGoogleDto {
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
