import { Module } from '@nestjs/common';
import { TareasCuentasService } from './tareas-cuentas';

@Module({
  providers: [TareasCuentasService],
  exports: [TareasCuentasService],
})
export class TareasCuentasModule {}
