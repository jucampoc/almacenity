import { Module } from '@nestjs/common';
import { ExcepcionesController } from './excepciones/excepciones.controller';
import { ExcepcionesRepository } from './excepciones/excepciones.repository';
import { ExcepcionesService } from './excepciones/excepciones.service';
import { FinanzasController } from './finanzas.controller';
import { FinanzasRepository } from './finanzas.repository';
import { FinanzasService } from './finanzas.service';
import { ReportesController } from './reportes/reportes.controller';
import { ReportesRepository } from './reportes/reportes.repository';
import { ReportesService } from './reportes/reportes.service';

@Module({
  controllers: [FinanzasController, ReportesController, ExcepcionesController],
  providers: [
    FinanzasService,
    FinanzasRepository,
    ReportesService,
    ReportesRepository,
    ExcepcionesService,
    ExcepcionesRepository,
  ],
  exports: [FinanzasService],
})
export class FinanzasModule {}
