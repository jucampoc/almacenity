import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { EmpresaPublicaGuard } from './empresa-publica.guard';
import { EmpresaPublicaRepository } from './empresa-publica.repository';
import { EmpresaPublicaService } from './empresa-publica.service';

@Module({
  imports: [ConfigModule],
  providers: [EmpresaPublicaRepository, EmpresaPublicaService, EmpresaPublicaGuard],
  exports: [EmpresaPublicaService, EmpresaPublicaGuard],
})
export class EmpresaPublicaModule {}
