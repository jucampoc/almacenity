import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  InternalServerErrorException,
  Logger,
  MethodNotAllowedException,
  NotFoundException,
  ServiceUnavailableException,
  UnsupportedMediaTypeException,
  type ArgumentsHost,
} from '@nestjs/common';
import type { HttpAdapterHost } from '@nestjs/core';
import { ThrottlerException } from '@nestjs/throttler';
import {
  FiltroExcepciones,
  MENSAJE_ERROR_INESPERADO,
  MENSAJE_JSON_INVALIDO,
  MENSAJE_PETICION_GRANDE,
  MENSAJE_RECURSO_INEXISTENTE,
  resolverExcepcion,
} from './filtro-excepciones';

function errorDeBodyParser(status: number, type: string, message: string) {
  return Object.assign(new Error(message), { status, statusCode: status, type, expose: true });
}
import { ServicioEnPausaException } from './servicio-en-pausa.exception';

describe('resolverExcepcion', function () {
  it('deja intacta una HttpException propia con mensaje en español', function () {
    const resultado = resolverExcepcion(new ConflictException('La categoría ya existe'));

    expect(resultado).toEqual({
      estado: 409,
      cuerpo: { message: 'La categoría ya existe', error: 'Conflict', statusCode: 409 },
      inesperada: false,
    });
  });

  it('deja intactos los arreglos de mensajes de validación', function () {
    const original = new BadRequestException(['El nombre es obligatorio']);

    expect(resolverExcepcion(original).cuerpo).toBe(original.getResponse());
  });

  it('deja intacto el 429 propio con su mensaje en español', function () {
    const mensaje = 'Demasiados intentos. Intenta de nuevo en 60 segundos.';

    expect(resolverExcepcion(new ThrottlerException(mensaje)).cuerpo).toEqual({
      statusCode: 429,
      message: mensaje,
      error: 'Too Many Requests',
    });
  });

  it('deja intacto un cuerpo propio sin mensaje, como el 503 de salud', function () {
    const cuerpo = { estado: 'error', baseDatos: 'desconectada' };

    expect(resolverExcepcion(new ServiceUnavailableException(cuerpo)).cuerpo).toEqual(cuerpo);
  });

  it('traduce el 404 de ruta inexistente', function () {
    expect(resolverExcepcion(new NotFoundException('Cannot GET /api/no-existe')).cuerpo).toEqual({
      message: MENSAJE_RECURSO_INEXISTENTE,
      error: 'Not Found',
      statusCode: 404,
    });
  });

  it.each([
    'Unexpected end of JSON input',
    "Expected property name or '}' in JSON at position 1 (line 1 column 2)",
  ])('traduce el JSON mal formado: %s', function (mensaje: string) {
    expect(resolverExcepcion(new BadRequestException(mensaje)).cuerpo).toMatchObject({
      statusCode: 400,
      message: MENSAJE_JSON_INVALIDO,
    });
  });

  it('traduce los errores crudos de body-parser', function () {
    expect(
      resolverExcepcion(errorDeBodyParser(413, 'entity.too.large', 'request entity too large')),
    ).toEqual({
      estado: 413,
      cuerpo: { statusCode: 413, message: MENSAJE_PETICION_GRANDE, error: 'Payload Too Large' },
      inesperada: false,
    });
    expect(
      resolverExcepcion(errorDeBodyParser(400, 'entity.parse.failed', 'Unexpected token')).cuerpo,
    ).toMatchObject({ statusCode: 400, message: MENSAJE_JSON_INVALIDO });
    expect(
      resolverExcepcion(errorDeBodyParser(415, 'encoding.unsupported', 'unsupported charset'))
        .cuerpo,
    ).toMatchObject({ statusCode: 415, message: 'El tipo de contenido no es compatible' });
  });

  it.each([
    [new MethodNotAllowedException(), 405, 'El método no está permitido para este recurso'],
    [new ForbiddenException(), 403, 'No tienes permiso para realizar esta acción'],
    [
      new ForbiddenException('Forbidden resource'),
      403,
      'No tienes permiso para realizar esta acción',
    ],
    [new UnsupportedMediaTypeException(), 415, 'El tipo de contenido no es compatible'],
    [
      new BadRequestException('Validation failed (numeric string is expected)'),
      400,
      'La petición no es válida',
    ],
    [new ThrottlerException(), 429, 'Demasiados intentos. Intenta de nuevo más tarde.'],
    [new HttpException('Gone', 410), 410, 'La petición no es válida'],
    [new InternalServerErrorException(), 500, MENSAJE_ERROR_INESPERADO],
  ])('traduce el mensaje genérico del framework (%#)', function (excepcion, estado, mensaje) {
    const resultado = resolverExcepcion(excepcion);

    expect(resultado.estado).toBe(estado);
    expect(resultado.cuerpo).toMatchObject({ statusCode: estado, message: mensaje });
  });

  it('un error interno responde 500 genérico sin exponer su mensaje ni su pila', function () {
    const resultado = resolverExcepcion(new Error('fallo secreto en la base de datos'));

    expect(resultado).toEqual({
      estado: 500,
      cuerpo: {
        statusCode: 500,
        message: MENSAJE_ERROR_INESPERADO,
        error: 'Internal Server Error',
      },
      inesperada: true,
    });
    expect(JSON.stringify(resultado.cuerpo)).not.toMatch(/secreto|at /);
  });
});

describe('FiltroExcepciones', function () {
  const adaptador = {
    reply: jest.fn(),
    setHeader: jest.fn(),
    getRequestMethod: jest.fn().mockReturnValue('POST'),
    getRequestUrl: jest.fn().mockReturnValue('/api/prueba?token=secreto'),
  };
  const anfitrion = {
    switchToHttp: function () {
      return {
        getRequest: function () {
          return { solicitud: true };
        },
        getResponse: function () {
          return { respuesta: true };
        },
      };
    },
  } as unknown as ArgumentsHost;
  const filtro = new FiltroExcepciones({ httpAdapter: adaptador } as unknown as HttpAdapterHost);

  beforeEach(function () {
    adaptador.reply.mockClear();
    adaptador.setHeader.mockClear();
  });

  it('registra el error no controlado con método, ruta sin consulta y pila, y responde 500 genérico', function () {
    const registrar = jest.spyOn(Logger.prototype, 'error').mockImplementation(function () {
      return undefined;
    });
    const error = new Error('fallo secreto');

    filtro.catch(error, anfitrion);

    expect(registrar).toHaveBeenCalledWith('Error no controlado en POST /api/prueba', error.stack);
    expect(adaptador.reply).toHaveBeenCalledWith(
      { respuesta: true },
      { statusCode: 500, message: MENSAJE_ERROR_INESPERADO, error: 'Internal Server Error' },
      500,
    );
    registrar.mockRestore();
  });

  it('una pausa responde 503 con Retry-After y un cuerpo sin el plazo; otro 503 no lo lleva (D207)', function () {
    filtro.catch(new ServicioEnPausaException('En pausa', 90), anfitrion);
    expect(adaptador.setHeader).toHaveBeenCalledWith({ respuesta: true }, 'Retry-After', '90');
    expect(adaptador.reply).toHaveBeenCalledWith(
      { respuesta: true },
      { statusCode: 503, message: 'En pausa', error: 'Service Unavailable' },
      503,
    );
    adaptador.setHeader.mockClear();
    filtro.catch(new ServiceUnavailableException('No disponible'), anfitrion);
    expect(adaptador.setHeader).not.toHaveBeenCalled();
  });

  it('no registra las excepciones HTTP controladas', function () {
    const registrar = jest.spyOn(Logger.prototype, 'error');

    filtro.catch(new NotFoundException('El producto no existe'), anfitrion);

    expect(registrar).not.toHaveBeenCalled();
    expect(adaptador.reply).toHaveBeenCalledWith(
      { respuesta: true },
      { statusCode: 404, message: 'El producto no existe', error: 'Not Found' },
      404,
    );
    registrar.mockRestore();
  });
});
