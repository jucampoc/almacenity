import { Module } from '@nestjs/common';
import { ProcesadorImagenes } from '../comun/imagenes/procesador-imagenes';
import { FotosProductoService } from './fotos-producto.service';
import { InventarioController } from './inventario.controller';
import { InventarioRepository } from './inventario.repository';
import { InventarioService } from './inventario.service';

@Module({
  controllers: [InventarioController],
  providers: [InventarioService, InventarioRepository, FotosProductoService, ProcesadorImagenes],
  exports: [InventarioService],
})
export class InventarioModule {}
