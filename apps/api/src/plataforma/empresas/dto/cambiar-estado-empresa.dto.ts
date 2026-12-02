import { IsDefined, IsInt, IsString, IsUUID, Matches, Max, MaxLength, Min } from 'class-validator';

export class CambiarEstadoEmpresaDto {
  @IsString({ message: 'El motivo es obligatorio' })
  @Matches(/\S/, { message: 'El motivo es obligatorio' })
  @MaxLength(500, { message: 'El motivo admite máximo 500 caracteres' })
  motivo: string;

  @Max(2_147_483_647, { message: 'La versión esperada no es válida' })
  @Min(0, { message: 'La versión esperada no es válida' })
  @IsInt({ message: 'La versión esperada no es válida' })
  @IsDefined({ message: 'La versión esperada es obligatoria' })
  versionEsperada: number;

  @IsUUID('4', { message: 'La clave de idempotencia debe ser un UUID' })
  @IsDefined({ message: 'La clave de idempotencia es obligatoria' })
  claveIdempotencia: string;
}
