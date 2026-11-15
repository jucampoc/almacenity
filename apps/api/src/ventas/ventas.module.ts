import { Module } from '@nestjs/common';
import { ProcesadorImagenes } from '../comun/imagenes/procesador-imagenes';
import { LimitesModule } from '../comun/limites/limites.module';
import { InventarioModule } from '../inventario/inventario.module';
import { ClientesController } from './clientes/clientes.controller';
import { ClientesRepository } from './clientes/clientes.repository';
import { ClientesService } from './clientes/clientes.service';
import { DevolucionesController } from './devoluciones/devoluciones.controller';
import { DevolucionesRepository } from './devoluciones/devoluciones.repository';
import { DevolucionesService } from './devoluciones/devoluciones.service';
import { FotosDevolucionService } from './devoluciones/fotos-devolucion.service';
import { PedidoDevolucionesController } from './devoluciones/pedido-devoluciones.controller';
import { EmpaqueController } from './empaque/empaque.controller';
import { EmpaqueRepository } from './empaque/empaque.repository';
import { EmpaqueService } from './empaque/empaque.service';
import { AnulacionFacturasService } from './facturas/anulacion.service';
import { FacturasController } from './facturas/facturas.controller';
import { FacturasRepository } from './facturas/facturas.repository';
import { FacturasService } from './facturas/facturas.service';
import { VentasController } from './ventas.controller';
import { VentasRepository } from './ventas.repository';
import { VentasService } from './ventas.service';

@Module({
  imports: [InventarioModule, LimitesModule],
  controllers: [
    VentasController,
    ClientesController,
    EmpaqueController,
    FacturasController,
    DevolucionesController,
    PedidoDevolucionesController,
  ],
  providers: [
    VentasService,
    VentasRepository,
    ClientesService,
    ClientesRepository,
    FacturasService,
    FacturasRepository,
    AnulacionFacturasService,
    EmpaqueService,
    EmpaqueRepository,
    DevolucionesService,
    DevolucionesRepository,
    FotosDevolucionService,
    ProcesadorImagenes,
  ],
  exports: [VentasService, ClientesService],
})
export class VentasModule {}
