import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import type { SolicitudInicioSesion } from '@almacenity/tipos';

export class IniciarSesionDto implements SolicitudInicioSesion {
  @IsString({ message: 'El teléfono debe ser un texto' })
  @IsNotEmpty({ message: 'El teléfono es obligatorio' })
  @MaxLength(20, { message: 'El teléfono no puede tener más de 20 caracteres' })
  telefono: string;

  @IsString({ message: 'La contraseña debe ser un texto' })
  @IsNotEmpty({ message: 'La contraseña es obligatoria' })
  @MaxLength(72, { message: 'La contraseña no puede tener más de 72 caracteres' })
  contrasena: string;
}
