import { Type } from 'class-transformer';
import {
  IsDefined,
  IsIn,
  IsNotEmpty,
  IsObject,
  IsString,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import type { Reautenticacion, SolicitudCodigoMfa } from '@almacenity/tipos';

export const TIPOS_REAUTENTICACION = ['totp', 'recuperacion', 'passkey'] as const;

export const MENSAJES_MFA_DTO = {
  codigoObligatorio: 'El código es obligatorio',
  codigoTexto: 'El código debe ser un texto de máximo 64 caracteres',
  respuestaObligatoria: 'La respuesta de la llave de acceso es obligatoria',
  tipoInvalido: 'El tipo de verificación debe ser totp, recuperacion o passkey',
  reautenticacionObligatoria: 'Confirma tu identidad con uno de tus factores',
};

export class CodigoMfaDto implements SolicitudCodigoMfa {
  @MaxLength(64, { message: MENSAJES_MFA_DTO.codigoTexto })
  @IsString({ message: MENSAJES_MFA_DTO.codigoTexto })
  @IsNotEmpty({ message: MENSAJES_MFA_DTO.codigoObligatorio })
  codigo: string;
}

export class RespuestaPasskeyDto {
  @IsObject({ message: MENSAJES_MFA_DTO.respuestaObligatoria })
  @IsDefined({ message: MENSAJES_MFA_DTO.respuestaObligatoria })
  respuesta: Record<string, unknown>;
}

export class ReautenticacionDto {
  @IsIn(TIPOS_REAUTENTICACION, { message: MENSAJES_MFA_DTO.tipoInvalido })
  @IsDefined({ message: MENSAJES_MFA_DTO.tipoInvalido })
  tipo: (typeof TIPOS_REAUTENTICACION)[number];

  @ValidateIf(function (dto: ReautenticacionDto) {
    return dto.tipo !== 'passkey';
  })
  @MaxLength(64, { message: MENSAJES_MFA_DTO.codigoTexto })
  @IsString({ message: MENSAJES_MFA_DTO.codigoTexto })
  @IsNotEmpty({ message: MENSAJES_MFA_DTO.codigoObligatorio })
  codigo?: string;

  @ValidateIf(function (dto: ReautenticacionDto) {
    return dto.tipo === 'passkey';
  })
  @IsObject({ message: MENSAJES_MFA_DTO.respuestaObligatoria })
  @IsDefined({ message: MENSAJES_MFA_DTO.respuestaObligatoria })
  respuesta?: Record<string, unknown>;
}

export class ConReautenticacionDto {
  @ValidateNested()
  @Type(function () {
    return ReautenticacionDto;
  })
  @IsObject({ message: MENSAJES_MFA_DTO.reautenticacionObligatoria })
  @IsDefined({ message: MENSAJES_MFA_DTO.reautenticacionObligatoria })
  reautenticacion: ReautenticacionDto;
}

export function reautenticacionDe(dto: ReautenticacionDto): Reautenticacion {
  if (dto.tipo === 'passkey') {
    return { tipo: 'passkey', respuesta: dto.respuesta ?? {} };
  }
  return { tipo: dto.tipo, codigo: dto.codigo ?? '' };
}
