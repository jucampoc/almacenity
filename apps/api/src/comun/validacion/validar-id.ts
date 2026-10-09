import { BadRequestException, ParseIntPipe } from '@nestjs/common';

export const VALIDAR_ID = new ParseIntPipe({
  exceptionFactory: function () {
    return new BadRequestException(['El id debe ser un número entero']);
  },
});
