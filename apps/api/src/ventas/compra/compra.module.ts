import { Module } from '@nestjs/common';
import { EmpresaPublicaModule } from '../../comun/empresa-publica/empresa-publica.module';
import { InventarioModule } from '../../inventario/inventario.module';
import { SeguridadModule } from '../../seguridad/seguridad.module';
import { ClientesRepository } from '../clientes/clientes.repository';
import { AvisosVinculoRepository } from './avisos-vinculo.repository';
import { AvisosVinculoService } from './avisos-vinculo.service';
import { CompraCentralController } from './compra-central.controller';
import { CompraTiendaController } from './compra-tienda.controller';
import { CompraRepository } from './compra.repository';
import { CompraService } from './compra.service';
import { ReclamosRepository } from './reclamos.repository';
import { ReclamosService } from './reclamos.service';
import { SeparacionRepository } from './separacion.repository';
import { SeparacionService } from './separacion.service';

@Module({
  imports: [EmpresaPublicaModule, InventarioModule, SeguridadModule],
  controllers: [CompraTiendaController, CompraCentralController],
  providers: [
    CompraService,
    CompraRepository,
    ReclamosService,
    ReclamosRepository,
    SeparacionService,
    SeparacionRepository,
    AvisosVinculoService,
    AvisosVinculoRepository,
    ClientesRepository,
  ],
})
export class CompraModule {}
