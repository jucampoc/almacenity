import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class IniciarSesionPlataformaDto {
  @MaxLength(320, { message: 'El correo no puede tener más de 320 caracteres' })
  @IsString({ message: 'El correo debe ser un texto' })
  @IsNotEmpty({ message: 'El correo es obligatorio' })
  correo: string;

  @MaxLength(1024, { message: 'La contraseña no puede tener más de 1024 caracteres' })
  @IsString({ message: 'La contraseña debe ser un texto' })
  @IsNotEmpty({ message: 'La contraseña es obligatoria' })
  contrasena: string;
}
