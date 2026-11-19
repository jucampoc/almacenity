import { Module } from '@nestjs/common';
import { ProcesadorImagenes } from '../comun/imagenes/procesador-imagenes';
import { LimitesModule } from '../comun/limites/limites.module';
import { PushModule } from '../comun/push/push.module';
import { EventosPedidosModule } from '../comun/tiempo-real/eventos-pedidos.module';
import { InventarioModule } from '../inventario/inventario.module';
import { AvisosPedidosService } from './avisos/avisos-pedidos.service';
import { ClientesController } from './clientes/clientes.controller';
import { ClientesRepository } from './clientes/clientes.repository';
import { ClientesService } from './clientes/clientes.service';
import { DevolucionesController } from './devoluciones/devoluciones.controller';
import { DevolucionesRepository } from './devoluciones/devoluciones.repository';
import { DevolucionesService } from './devoluciones/devoluciones.service';
import { FotosDevolucionService } from './devoluciones/fotos-devolucion.service';
import { PedidoDevolucionesController } from './devoluciones/pedido-devoluciones.controller';
import { EmpaqueController } from './empaque/empaque.controller';
import { EntregasController } from './entregas/entregas.controller';
import { EntregasRepository } from './entregas/entregas.repository';
import { EntregasService } from './entregas/entregas.service';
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
  imports: [InventarioModule, LimitesModule, PushModule, EventosPedidosModule],
  controllers: [
    VentasController,
    ClientesController,
    EmpaqueController,
    FacturasController,
    DevolucionesController,
    PedidoDevolucionesController,
    EntregasController,
  ],
  providers: [
    VentasService,
    AvisosPedidosService,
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
    EntregasService,
    EntregasRepository,
  ],
  exports: [VentasService, ClientesService],
})
export class VentasModule {}
