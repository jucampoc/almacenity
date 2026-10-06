import { Module } from '@nestjs/common';
import { FinanzasController } from './finanzas.controller';
import { FinanzasRepository } from './finanzas.repository';
import { FinanzasService } from './finanzas.service';

@Module({
  controllers: [FinanzasController],
  providers: [FinanzasService, FinanzasRepository],
  exports: [FinanzasService],
})
export class FinanzasModule {}
