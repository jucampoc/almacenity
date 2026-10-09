import { BadRequestException } from '@nestjs/common';
import type { ValidationError } from 'class-validator';

function extraerMensajes(errores: ValidationError[], ruta: string): string[] {
  const mensajes: string[] = [];
  errores.forEach(function (error) {
    const propiedad = ruta ? `${ruta}.${error.property}` : error.property;
    Object.entries(error.constraints ?? {}).forEach(function ([regla, mensaje]) {
      mensajes.push(
        regla === 'whitelistValidation' ? `La propiedad ${propiedad} no está permitida` : mensaje,
      );
    });
    mensajes.push(...extraerMensajes(error.children ?? [], propiedad));
  });
  return mensajes;
}

export function crearExcepcionValidacion(errores: ValidationError[]): BadRequestException {
  return new BadRequestException(extraerMensajes(errores, ''));
}
