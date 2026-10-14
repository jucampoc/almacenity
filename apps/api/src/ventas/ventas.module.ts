import { Module } from '@nestjs/common';
import { LimitesModule } from '../comun/limites/limites.module';
import { InventarioModule } from '../inventario/inventario.module';
import { ClientesController } from './clientes/clientes.controller';
import { ClientesRepository } from './clientes/clientes.repository';
import { ClientesService } from './clientes/clientes.service';
import { FacturasRepository } from './facturas/facturas.repository';
import { FacturasService } from './facturas/facturas.service';
import { VentasController } from './ventas.controller';
import { VentasRepository } from './ventas.repository';
import { VentasService } from './ventas.service';

@Module({
  imports: [InventarioModule, LimitesModule],
  controllers: [VentasController, ClientesController],
  providers: [
    VentasService,
    VentasRepository,
    ClientesService,
    ClientesRepository,
    FacturasService,
    FacturasRepository,
  ],
  exports: [VentasService, ClientesService],
})
export class VentasModule {}
