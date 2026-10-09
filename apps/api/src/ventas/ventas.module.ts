import { Module } from '@nestjs/common';
import { VentasController } from './ventas.controller';
import { VentasRepository } from './ventas.repository';
import { VentasService } from './ventas.service';

@Module({
  controllers: [VentasController],
  providers: [VentasService, VentasRepository],
  exports: [VentasService],
})
export class VentasModule {}
