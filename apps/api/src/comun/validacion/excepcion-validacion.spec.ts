import { BadRequestException } from '@nestjs/common';
import type { ValidationError } from 'class-validator';
import { crearExcepcionValidacion } from './excepcion-validacion';

function crearError(
  property: string,
  constraints: Record<string, string>,
  children: ValidationError[] = [],
): ValidationError {
  return { property, constraints, children };
}

describe('crearExcepcionValidacion', function () {
  it('traduce las propiedades no permitidas y conserva los demás mensajes', function () {
    const excepcion = crearExcepcionValidacion([
      crearError('telefono', { isNotEmpty: 'El teléfono es obligatorio' }),
      crearError('rol', { whitelistValidation: 'property rol should not exist' }),
    ]);

    expect(excepcion).toBeInstanceOf(BadRequestException);
    expect(excepcion.getResponse()).toEqual({
      message: ['El teléfono es obligatorio', 'La propiedad rol no está permitida'],
      error: 'Bad Request',
      statusCode: 400,
    });
  });

  it('incluye la ruta completa en propiedades anidadas no permitidas', function () {
    const excepcion = crearExcepcionValidacion([
      crearError('direccion', {}, [
        crearError('extra', { whitelistValidation: 'property extra should not exist' }),
      ]),
    ]);

    expect(excepcion.getResponse()).toEqual({
      message: ['La propiedad direccion.extra no está permitida'],
      error: 'Bad Request',
      statusCode: 400,
    });
  });
});
