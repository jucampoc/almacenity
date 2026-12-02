import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AutenticacionPlataformaController } from './autenticacion/autenticacion-plataforma.controller';
import { AutenticacionPlataformaRepository } from './autenticacion/autenticacion-plataforma.repository';
import { AutenticacionPlataformaService } from './autenticacion/autenticacion-plataforma.service';
import { OrigenPlataformaService } from './autenticacion/origen-plataforma.service';
import { PlataformaGuard } from './autenticacion/plataforma.guard';
import { ConexionPlataformaModule } from './conexion/conexion-plataforma.module';
import { SesionesPlataformaModule } from './sesiones/sesiones-plataforma.module';

@Module({
  imports: [ConexionPlataformaModule, SesionesPlataformaModule],
  controllers: [AutenticacionPlataformaController],
  providers: [
    OrigenPlataformaService,
    AutenticacionPlataformaRepository,
    AutenticacionPlataformaService,
    { provide: APP_GUARD, useClass: PlataformaGuard },
  ],
  exports: [OrigenPlataformaService, AutenticacionPlataformaService],
})
export class PlataformaModule {}
