import { IsString, MaxLength, MinLength } from 'class-validator';

export class CambiarSubdominioPropioDto {
  @IsString({ message: 'La dirección es obligatoria' })
  @MinLength(1, { message: 'La dirección es obligatoria' })
  @MaxLength(63, { message: 'La dirección admite máximo 63 caracteres' })
  subdominio: string;
}
