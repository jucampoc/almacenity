import { BadRequestException, ParseIntPipe, ParseUUIDPipe } from '@nestjs/common';

export const VALIDAR_ID = new ParseIntPipe({
  exceptionFactory: function () {
    return new BadRequestException(['El id debe ser un número entero']);
  },
});

export const VALIDAR_UUID = new ParseUUIDPipe({
  version: '4',
  exceptionFactory: function () {
    return new BadRequestException(['El identificador no es válido']);
  },
});
