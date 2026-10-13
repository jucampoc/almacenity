import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { crearOpcionesLimites } from './limites';
import { RegistroPedidos, RegistroPedidosEmpleado } from './pedidos-por-cliente';
import { RegistroAltas } from './registro-altas';
import { RegistroFallos } from './registro-fallos';

@Module({
  imports: [
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: crearOpcionesLimites,
    }),
  ],
  providers: [RegistroFallos, RegistroAltas, RegistroPedidos, RegistroPedidosEmpleado],
  exports: [
    ThrottlerModule,
    RegistroFallos,
    RegistroAltas,
    RegistroPedidos,
    RegistroPedidosEmpleado,
  ],
})
export class LimitesModule {}
