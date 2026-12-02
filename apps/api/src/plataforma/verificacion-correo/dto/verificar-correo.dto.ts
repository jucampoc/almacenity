import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class VerificarCorreoDto {
  @MaxLength(128, { message: 'El enlace de verificación no es válido' })
  @IsString({ message: 'El enlace de verificación no es válido' })
  @IsNotEmpty({ message: 'El enlace de verificación no es válido' })
  token: string;
}
