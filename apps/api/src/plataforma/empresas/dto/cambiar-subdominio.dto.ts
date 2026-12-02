import { IsString, MaxLength, MinLength } from 'class-validator';

export class CambiarSubdominioDto {
  @IsString({ message: 'El subdominio es obligatorio' })
  @MinLength(1, { message: 'El subdominio es obligatorio' })
  @MaxLength(63, { message: 'El subdominio admite máximo 63 caracteres' })
  subdominio: string;
}
