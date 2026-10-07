import { Module } from '@nestjs/common';
import { ProcesadorImagenes } from '../comun/imagenes/procesador-imagenes';
import { AlertasStockRepository } from './alertas/alertas-stock.repository';
import { AlertasStockService } from './alertas/alertas-stock.service';
import { FotosProductoService } from './fotos-producto.service';
import { MovimientosRepository } from './movimientos/movimientos.repository';
import { MovimientosService } from './movimientos/movimientos.service';
import { InventarioController } from './inventario.controller';
import { InventarioRepository } from './inventario.repository';
import { InventarioService } from './inventario.service';

@Module({
  controllers: [InventarioController],
  providers: [
    InventarioService,
    InventarioRepository,
    FotosProductoService,
    ProcesadorImagenes,
    MovimientosService,
    MovimientosRepository,
    AlertasStockService,
    AlertasStockRepository,
  ],
  exports: [InventarioService, MovimientosService],
})
export class InventarioModule {}
