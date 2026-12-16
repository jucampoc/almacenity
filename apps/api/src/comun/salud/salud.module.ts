import { Module } from '@nestjs/common';
import { LimitesPlataformaModule } from '../../plataforma/limites/limites-plataforma.module';
import { SaludController } from './salud.controller';
import { SaludService } from './salud.service';

@Module({
  imports: [LimitesPlataformaModule],
  controllers: [SaludController],
  providers: [SaludService],
})
export class SaludModule {}
