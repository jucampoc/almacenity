import { Module } from '@nestjs/common';
import { CorreoModule } from '../../comun/correo/correo.module';
import { AvisosSuscripcionRepository } from './avisos-suscripcion.repository';
import { AvisosSuscripcionService } from './avisos-suscripcion.service';

@Module({
  imports: [CorreoModule],
  providers: [AvisosSuscripcionRepository, AvisosSuscripcionService],
})
export class AvisosSuscripcionModule {}
