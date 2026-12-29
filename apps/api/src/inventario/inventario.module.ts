import { Module } from '@nestjs/common';
import { EmpresaPublicaModule } from '../comun/empresa-publica/empresa-publica.module';
import { ProcesadorImagenes } from '../comun/imagenes/procesador-imagenes';
import { OrigenCentralService } from '../seguridad/sesiones/origen-central.service';
import { AlertasStockRepository } from './alertas/alertas-stock.repository';
import { AlertasStockService } from './alertas/alertas-stock.service';
import { BienvenidaController } from './bienvenida/bienvenida.controller';
import { BienvenidaRepository } from './bienvenida/bienvenida.repository';
import { BienvenidaService } from './bienvenida/bienvenida.service';
import { CatalogoController } from './catalogo/catalogo.controller';
import { CatalogoRepository } from './catalogo/catalogo.repository';
import { CatalogoService } from './catalogo/catalogo.service';
import { EnlacesTiendaController } from './enlaces-tienda/enlaces-tienda.controller';
import { EnlacesTiendaRepository } from './enlaces-tienda/enlaces-tienda.repository';
import { EnlacesTiendaService } from './enlaces-tienda/enlaces-tienda.service';
import { FotosProductoService } from './fotos-producto.service';
import { CatalogoMayoristaController } from './mayorista/catalogo-mayorista.controller';
import { MayoristaController } from './mayorista/mayorista.controller';
import { MayoristaRepository } from './mayorista/mayorista.repository';
import { MayoristaService } from './mayorista/mayorista.service';
import { MovimientosRepository } from './movimientos/movimientos.repository';
import { MovimientosService } from './movimientos/movimientos.service';
import { ReservasRepository } from './reservas/reservas.repository';
import { ReservasService } from './reservas/reservas.service';
import { InventarioController } from './inventario.controller';
import { InventarioRepository } from './inventario.repository';
import { InventarioService } from './inventario.service';

@Module({
  imports: [EmpresaPublicaModule],
  controllers: [
    InventarioController,
    CatalogoController,
    CatalogoMayoristaController,
    MayoristaController,
    EnlacesTiendaController,
    BienvenidaController,
  ],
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
    MayoristaService,
    MayoristaRepository,
    EnlacesTiendaService,
    EnlacesTiendaRepository,
    BienvenidaService,
    BienvenidaRepository,
    OrigenCentralService,
  ],
  exports: [
    InventarioService,
    MovimientosService,
    ReservasService,
    CatalogoService,
    MayoristaService,
  ],
})
export class InventarioModule {}
