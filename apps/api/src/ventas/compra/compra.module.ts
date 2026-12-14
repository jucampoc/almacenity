import { Module } from '@nestjs/common';
import { EmpresaPublicaModule } from '../../comun/empresa-publica/empresa-publica.module';
import { InventarioModule } from '../../inventario/inventario.module';
import { SeguridadModule } from '../../seguridad/seguridad.module';
import { ClientesRepository } from '../clientes/clientes.repository';
import { CompraCentralController } from './compra-central.controller';
import { CompraTiendaController } from './compra-tienda.controller';
import { CompraRepository } from './compra.repository';
import { CompraService } from './compra.service';
import { ReclamosRepository } from './reclamos.repository';
import { ReclamosService } from './reclamos.service';

@Module({
  imports: [EmpresaPublicaModule, InventarioModule, SeguridadModule],
  controllers: [CompraTiendaController, CompraCentralController],
  providers: [
    CompraService,
    CompraRepository,
    ReclamosService,
    ReclamosRepository,
    ClientesRepository,
  ],
})
export class CompraModule {}
