import { Module } from '@nestjs/common';
import { LimitesModule } from '../comun/limites/limites.module';
import { InventarioModule } from '../inventario/inventario.module';
import { VentasController } from './ventas.controller';
import { VentasRepository } from './ventas.repository';
import { VentasService } from './ventas.service';

@Module({
  imports: [InventarioModule, LimitesModule],
  controllers: [VentasController],
  providers: [VentasService, VentasRepository],
  exports: [VentasService],
})
export class VentasModule {}
