import { Module } from '@nestjs/common';
import { ConexionLimitesService } from './conexion-limites.service';
import { ConexionPlataformaService } from './conexion-plataforma.service';

@Module({
  providers: [ConexionPlataformaService, ConexionLimitesService],
  exports: [ConexionPlataformaService, ConexionLimitesService],
})
export class ConexionPlataformaModule {}
