import { BadRequestException, ParseIntPipe } from '@nestjs/common';
import { MENSAJE_NUMERO_FACTURA, MENSAJES_MIS_PEDIDOS } from './mensajes-ventas';

export const VALIDAR_NUMERO_PEDIDO = new ParseIntPipe({
  exceptionFactory: function () {
    return new BadRequestException([MENSAJES_MIS_PEDIDOS.numeroEntero]);
  },
});

export const VALIDAR_NUMERO_FACTURA = new ParseIntPipe({
  exceptionFactory: function () {
    return new BadRequestException([MENSAJE_NUMERO_FACTURA]);
  },
});
