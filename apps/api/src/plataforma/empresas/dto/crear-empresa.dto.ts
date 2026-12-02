import { IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class CrearEmpresaDto {
  @IsString({ message: 'El nombre es obligatorio' })
  @MinLength(1, { message: 'El nombre es obligatorio' })
  @MaxLength(100, { message: 'El nombre admite máximo 100 caracteres' })
  @Matches(/\S/, { message: 'El nombre es obligatorio' })
  nombre: string;

  @IsString({ message: 'El identificador es obligatorio' })
  @MinLength(1, { message: 'El identificador es obligatorio' })
  @MaxLength(63, { message: 'El identificador admite máximo 63 caracteres' })
  identificador: string;

  @IsOptional()
  @IsString({ message: 'El subdominio debe ser texto' })
  @MinLength(1, { message: 'El subdominio no puede estar vacío' })
  @MaxLength(63, { message: 'El subdominio admite máximo 63 caracteres' })
  subdominio?: string;
}
