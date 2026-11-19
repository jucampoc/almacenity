import { Module } from '@nestjs/common';
import { EventosPedidos } from './eventos-pedidos';

@Module({
  providers: [EventosPedidos],
  exports: [EventosPedidos],
})
export class EventosPedidosModule {}
