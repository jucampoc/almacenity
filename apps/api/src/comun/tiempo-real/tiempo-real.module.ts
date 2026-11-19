import { Module } from '@nestjs/common';
import { SeguridadModule } from '../../seguridad/seguridad.module';
import { EventosPedidosModule } from './eventos-pedidos.module';
import { TiempoRealController } from './tiempo-real.controller';
import { TiempoRealService } from './tiempo-real.service';

@Module({
  imports: [SeguridadModule, EventosPedidosModule],
  controllers: [TiempoRealController],
  providers: [TiempoRealService],
})
export class TiempoRealModule {}
