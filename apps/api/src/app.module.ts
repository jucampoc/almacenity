import { Module, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_PIPE } from '@nestjs/core';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AlertasModule } from './comun/alertas/alertas.module';
import { AlmacenamientoModule } from './comun/almacenamiento/almacenamiento.module';
import { ConfiguracionModule } from './comun/configuracion/configuracion.module';
import { ContextoModule } from './comun/contexto/contexto.module';
import { TiempoRealModule } from './comun/tiempo-real/tiempo-real.module';
import { FiltroExcepciones } from './comun/filtros/filtro-excepciones';
import { crearExcepcionValidacion } from './comun/validacion/excepcion-validacion';
import { SaludModule } from './comun/salud/salud.module';
import { FinanzasModule } from './finanzas/finanzas.module';
import { InventarioModule } from './inventario/inventario.module';
import { PlataformaModule } from './plataforma/plataforma.module';
import { PrismaModule } from './prisma/prisma.module';
import { AvisosSuscripcionModule } from './seguridad/avisos-suscripcion/avisos-suscripcion.module';
import { SeguridadModule } from './seguridad/seguridad.module';
import { VentasModule } from './ventas/ventas.module';
import { CompraModule } from './ventas/compra/compra.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    AlertasModule,
    ContextoModule,
    PrismaModule,
    AlmacenamientoModule,
    ConfiguracionModule,
    SeguridadModule,
    AvisosSuscripcionModule,
    InventarioModule,
    VentasModule,
    CompraModule,
    FinanzasModule,
    TiempoRealModule,
    SaludModule,
    PlataformaModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    { provide: APP_FILTER, useClass: FiltroExcepciones },
    {
      provide: APP_PIPE,
      useValue: new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        stopAtFirstError: true,
        exceptionFactory: crearExcepcionValidacion,
      }),
    },
  ],
})
export class AppModule {}
