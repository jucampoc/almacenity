import { Module } from '@nestjs/common';
import { EmpresaPublicaModule } from '../empresa-publica/empresa-publica.module';
import { ConfiguracionController } from './configuracion.controller';
import { ConfiguracionService } from './configuracion.service';

@Module({
  imports: [EmpresaPublicaModule],
  controllers: [ConfiguracionController],
  providers: [ConfiguracionService],
})
export class ConfiguracionModule {}
