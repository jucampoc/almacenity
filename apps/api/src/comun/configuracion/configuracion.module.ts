import { Module } from '@nestjs/common';
import { EmpresaPublicaModule } from '../empresa-publica/empresa-publica.module';
import { AccesoController, ConfiguracionController } from './configuracion.controller';
import { ConfiguracionService } from './configuracion.service';

@Module({
  imports: [EmpresaPublicaModule],
  controllers: [ConfiguracionController, AccesoController],
  providers: [ConfiguracionService],
})
export class ConfiguracionModule {}
