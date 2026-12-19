import { Module } from '@nestjs/common';
import { CorreoModule } from '../../comun/correo/correo.module';
import { AvisosSuscripcionController } from './avisos-suscripcion.controller';
import { AvisosSuscripcionRepository } from './avisos-suscripcion.repository';
import { AvisosSuscripcionService } from './avisos-suscripcion.service';

@Module({
  imports: [CorreoModule],
  controllers: [AvisosSuscripcionController],
  providers: [AvisosSuscripcionRepository, AvisosSuscripcionService],
})
export class AvisosSuscripcionModule {}
