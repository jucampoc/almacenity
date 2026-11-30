import { Module } from '@nestjs/common';
import { EmpresaPublicaModule } from '../comun/empresa-publica/empresa-publica.module';
import { ProcesadorImagenes } from '../comun/imagenes/procesador-imagenes';
import { AlertasStockRepository } from './alertas/alertas-stock.repository';
import { AlertasStockService } from './alertas/alertas-stock.service';
import { CatalogoController } from './catalogo/catalogo.controller';
import { CatalogoRepository } from './catalogo/catalogo.repository';
import { CatalogoService } from './catalogo/catalogo.service';
import { FotosProductoService } from './fotos-producto.service';
import { MovimientosRepository } from './movimientos/movimientos.repository';
import { MovimientosService } from './movimientos/movimientos.service';
import { ReservasRepository } from './reservas/reservas.repository';
import { ReservasService } from './reservas/reservas.service';
import { InventarioController } from './inventario.controller';
import { InventarioRepository } from './inventario.repository';
import { InventarioService } from './inventario.service';

@Module({
  imports: [EmpresaPublicaModule],
  controllers: [InventarioController, CatalogoController],
  providers: [
    InventarioService,
    InventarioRepository,
    FotosProductoService,
    ProcesadorImagenes,
    MovimientosService,
    MovimientosRepository,
    ReservasService,
    ReservasRepository,
    AlertasStockService,
    AlertasStockRepository,
    CatalogoService,
    CatalogoRepository,
  ],
  exports: [InventarioService, MovimientosService, ReservasService, CatalogoService],
})
export class InventarioModule {}
