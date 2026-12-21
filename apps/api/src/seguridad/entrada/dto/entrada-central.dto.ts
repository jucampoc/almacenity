import { IsNotEmpty, IsOptional, IsString, MaxLength, ValidateIf } from 'class-validator';
import type { SolicitudEntradaCentral } from '@almacenity/tipos';
import { AceptacionesAccesoDto, ReglasAceptacionesAcceso } from '../../cuentas/dto/cuentas.dto';

export class EntradaCentralDto implements SolicitudEntradaCentral {
  @IsOptional()
  @MaxLength(60, { message: 'El código de empresa no puede tener más de 60 caracteres' })
  @IsString({ message: 'El código de empresa debe ser un texto' })
  codigoEmpresa?: string;

  @ValidateIf(function (solicitud: EntradaCentralDto) {
    return solicitud.correo === undefined;
  })
  @MaxLength(254, { message: 'El correo o nombre de usuario no puede tener más de 254 caracteres' })
  @IsString({ message: 'El correo o nombre de usuario debe ser un texto' })
  @IsNotEmpty({ message: 'El correo o nombre de usuario es obligatorio' })
  identificador?: string;

  @ValidateIf(function (solicitud: EntradaCentralDto) {
    return solicitud.identificador === undefined;
  })
  @MaxLength(254, { message: 'El correo o nombre de usuario no puede tener más de 254 caracteres' })
  @IsString({ message: 'El correo o nombre de usuario debe ser un texto' })
  @IsNotEmpty({ message: 'El correo o nombre de usuario es obligatorio' })
  correo?: string;

  @MaxLength(200, { message: 'La contraseña no puede tener más de 200 caracteres' })
  @IsString({ message: 'La contraseña debe ser un texto' })
  @IsNotEmpty({ message: 'La contraseña es obligatoria' })
  contrasena: string;

  @ReglasAceptacionesAcceso()
  aceptaciones?: AceptacionesAccesoDto;
}
