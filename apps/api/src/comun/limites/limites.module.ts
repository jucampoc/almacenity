import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { crearOpcionesLimites } from './limites';
import { RegistroPedidos } from './pedidos-por-cliente';
import { RegistroAltas } from './registro-altas';
import { RegistroFallos } from './registro-fallos';

@Module({
  imports: [
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: crearOpcionesLimites,
    }),
  ],
  providers: [RegistroFallos, RegistroAltas, RegistroPedidos],
  exports: [ThrottlerModule, RegistroFallos, RegistroAltas, RegistroPedidos],
})
export class LimitesModule {}
