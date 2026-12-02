import { Module } from '@nestjs/common';
import { PROVEEDOR_ALMACEN_LIMITES } from './almacen-limites.provider';
import { InterceptorFallosPlataforma } from './limitar-fallos-plataforma';
import { LimitesInvitacionesService } from './limites-invitaciones.service';
import { LimitesPlataformaService } from './limites-plataforma.service';

@Module({
  providers: [
    PROVEEDOR_ALMACEN_LIMITES,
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
