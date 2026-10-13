import { BadRequestException, ParseIntPipe } from '@nestjs/common';
import { MENSAJES_MIS_PEDIDOS } from './mensajes-ventas';

export const VALIDAR_NUMERO_PEDIDO = new ParseIntPipe({
  exceptionFactory: function () {
    return new BadRequestException([MENSAJES_MIS_PEDIDOS.numeroEntero]);
  },
});
