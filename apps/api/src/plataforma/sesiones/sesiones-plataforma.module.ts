import { Module } from '@nestjs/common';
import { ConexionPlataformaModule } from '../conexion/conexion-plataforma.module';
import { PurgaSesionesPlataformaService } from './purga-sesiones-plataforma.service';
import { SesionesPlataformaService } from './sesiones-plataforma.service';

@Module({
  imports: [ConexionPlataformaModule],
  providers: [SesionesPlataformaService, PurgaSesionesPlataformaService],
  exports: [SesionesPlataformaService],
})
export class SesionesPlataformaModule {}
