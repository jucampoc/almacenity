import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import type { SolicitudInicioSesion } from '@almacenity/tipos';

export class IniciarSesionDto implements SolicitudInicioSesion {
  @MaxLength(20, { message: 'El teléfono no puede tener más de 20 caracteres' })
  @IsString({ message: 'El teléfono debe ser un texto' })
  @IsNotEmpty({ message: 'El teléfono es obligatorio' })
  telefono: string;

  @MaxLength(72, { message: 'La contraseña no puede tener más de 72 caracteres' })
  @IsString({ message: 'La contraseña debe ser un texto' })
  @IsNotEmpty({ message: 'La contraseña es obligatoria' })
  contrasena: string;
}
