import { Module } from '@nestjs/common';
import { FinanzasController } from './finanzas.controller';
import { FinanzasRepository } from './finanzas.repository';
import { FinanzasService } from './finanzas.service';
import { ReportesController } from './reportes/reportes.controller';
import { ReportesRepository } from './reportes/reportes.repository';
import { ReportesService } from './reportes/reportes.service';

@Module({
  controllers: [FinanzasController, ReportesController],
  providers: [FinanzasService, FinanzasRepository, ReportesService, ReportesRepository],
  exports: [FinanzasService],
})
export class FinanzasModule {}
