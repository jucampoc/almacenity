import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class CodigoMfaDto {
  @MaxLength(32, { message: 'El código no es válido' })
  @IsString({ message: 'El código no es válido' })
  @IsNotEmpty({ message: 'El código es obligatorio' })
  codigo: string;
}
