import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { AlertasService } from '../alertas/alertas.service';
import {
  ALMACEN_LIMITES_PLATAFORMA,
  type AlmacenLimitesPlataforma,
} from '../../plataforma/limites/almacen-limites';
import { LimitesPlataformaModule } from '../../plataforma/limites/limites-plataforma.module';
import { AlmacenSolicitudesCompartido, generalCompartido } from './almacen-solicitudes';
import { crearOpcionesLimites } from './limites';
import { RegistroPedidos, RegistroPedidosEmpleado } from './pedidos-por-cliente';
import { RegistroAltas } from './registro-altas';
import { RegistroFallos } from './registro-fallos';

@Module({
  imports: [
    ThrottlerModule.forRootAsync({
      imports: [LimitesPlataformaModule],
      inject: [ConfigService, ALMACEN_LIMITES_PLATAFORMA, AlertasService],
      useFactory: function (
        configuracion: ConfigService,
        almacen: AlmacenLimitesPlataforma,
        alertas: AlertasService,
      ) {
        return crearOpcionesLimites(
          configuracion,
          generalCompartido(configuracion)
            ? new AlmacenSolicitudesCompartido(almacen, alertas)
            : undefined,
        );
      },
    }),
  ],
  providers: [RegistroFallos, RegistroAltas, RegistroPedidos, RegistroPedidosEmpleado],
  exports: [
    ThrottlerModule,
    RegistroFallos,
    RegistroAltas,
    RegistroPedidos,
    RegistroPedidosEmpleado,
  ],
})
export class LimitesModule {}
