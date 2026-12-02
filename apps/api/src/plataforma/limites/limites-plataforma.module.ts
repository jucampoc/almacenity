import { Module } from '@nestjs/common';
import { ConexionPlataformaModule } from '../conexion/conexion-plataforma.module';
import { PROVEEDOR_ALMACEN_LIMITES } from './almacen-limites.provider';
import { InterceptorFallosPlataforma } from './limitar-fallos-plataforma';
import { LimitesInvitacionesService } from './limites-invitaciones.service';
import { LimitesPlataformaService } from './limites-plataforma.service';
import { PurgaLimitesPlataformaService } from './purga-limites-plataforma.service';

@Module({
  imports: [ConexionPlataformaModule],
  providers: [
    PROVEEDOR_ALMACEN_LIMITES,
    PurgaLimitesPlataformaService,
    LimitesPlataformaService,
    LimitesInvitacionesService,
    InterceptorFallosPlataforma,
  ],
  exports: [
    PROVEEDOR_ALMACEN_LIMITES,
    LimitesPlataformaService,
    LimitesInvitacionesService,
    InterceptorFallosPlataforma,
  ],
})
export class LimitesPlataformaModule {}
