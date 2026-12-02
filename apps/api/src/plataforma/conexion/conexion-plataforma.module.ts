import { Module } from '@nestjs/common';
import { ConexionPlataformaService } from './conexion-plataforma.service';

@Module({
  providers: [ConexionPlataformaService],
  exports: [ConexionPlataformaService],
})
export class ConexionPlataformaModule {}
