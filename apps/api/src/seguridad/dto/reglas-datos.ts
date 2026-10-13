import { applyDecorators } from '@nestjs/common';
import { IsNotEmpty, IsString, Length, Matches, MaxLength } from 'class-validator';
import { MENSAJES_USUARIO } from './mensajes-usuario';

export function ReglasNombre() {
  return applyDecorators(
    IsNotEmpty({ message: MENSAJES_USUARIO.nombreObligatorio }),
    IsString({ message: MENSAJES_USUARIO.nombreTexto }),
    MaxLength(100, { message: MENSAJES_USUARIO.nombreLongitud }),
  );
}

export function ReglasTelefono() {
  return applyDecorators(
    IsNotEmpty({ message: MENSAJES_USUARIO.telefonoObligatorio }),
    IsString({ message: MENSAJES_USUARIO.telefonoTexto }),
    Matches(/^\d+$/, { message: MENSAJES_USUARIO.telefonoDigitos }),
    Length(7, 15, { message: MENSAJES_USUARIO.telefonoLongitud }),
  );
}

export function ReglasDireccion() {
  return applyDecorators(
    IsNotEmpty({ message: MENSAJES_USUARIO.direccionObligatoria }),
    IsString({ message: MENSAJES_USUARIO.direccionTexto }),
    MaxLength(200, { message: MENSAJES_USUARIO.direccionLongitud }),
  );
}
