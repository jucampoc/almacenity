import { Module } from '@nestjs/common';
import { ProcesadorImagenes } from '../comun/imagenes/procesador-imagenes';
import { AlertasStockRepository } from './alertas/alertas-stock.repository';
import { AlertasStockService } from './alertas/alertas-stock.service';
import { CatalogoController } from './catalogo/catalogo.controller';
import { CatalogoRepository } from './catalogo/catalogo.repository';
import { CatalogoService } from './catalogo/catalogo.service';
import { FotosProductoService } from './fotos-producto.service';
import { MovimientosRepository } from './movimientos/movimientos.repository';
import { MovimientosService } from './movimientos/movimientos.service';
import { InventarioController } from './inventario.controller';
import { InventarioRepository } from './inventario.repository';
import { InventarioService } from './inventario.service';

@Module({
  controllers: [InventarioController, CatalogoController],
  providers: [
    InventarioService,
    InventarioRepository,
    FotosProductoService,
    ProcesadorImagenes,
    MovimientosService,
    MovimientosRepository,
    AlertasStockService,
    AlertasStockRepository,
    CatalogoService,
    CatalogoRepository,
  ],
  exports: [InventarioService, MovimientosService, CatalogoService],
})
export class InventarioModule {}
