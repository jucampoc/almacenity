import { Module } from '@nestjs/common';
import { SeguridadController } from './seguridad.controller';
import { SeguridadRepository } from './seguridad.repository';
import { SeguridadService } from './seguridad.service';

@Module({
  controllers: [SeguridadController],
  providers: [SeguridadService, SeguridadRepository],
  exports: [SeguridadService],
})
export class SeguridadModule {}
