import { Module } from '@nestjs/common';
import { CORREO_TRANSACCIONAL } from './correo-transaccional';
import { PROVEEDOR_CORREO_TRANSACCIONAL } from './proveedor-correo-transaccional';

@Module({
  providers: [PROVEEDOR_CORREO_TRANSACCIONAL],
  exports: [CORREO_TRANSACCIONAL],
})
export class CorreoModule {}
