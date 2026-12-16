import { Module } from '@nestjs/common';
import { CorreoSalienteService } from './correo-saliente.service';
import { PlazosCorreoRepository } from './plazos-correo.repository';
import { PROVEEDOR_CORREO_TRANSACCIONAL } from './proveedor-correo-transaccional';

@Module({
  providers: [PROVEEDOR_CORREO_TRANSACCIONAL, PlazosCorreoRepository, CorreoSalienteService],
  exports: [CorreoSalienteService],
})
export class CorreoModule {}
