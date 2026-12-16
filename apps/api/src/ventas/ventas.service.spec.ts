import { AlertasModule } from '../comun/alertas/alertas.module';
import { ConfigModule } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { ALMACENAMIENTO_ARCHIVOS } from '../comun/almacenamiento/almacenamiento-archivos';
import { AlmacenamientoModule } from '../comun/almacenamiento/almacenamiento.module';
import { FIRMA_ARCHIVOS } from '../comun/almacenamiento/firma-archivos';
import { PrismaModule } from '../prisma/prisma.module';
import { PrismaService } from '../prisma/prisma.service';
import { VentasController } from './ventas.controller';
import { VentasModule } from './ventas.module';
import { VentasService } from './ventas.service';

describe('VentasModule', function () {
  let modulo: TestingModule;

  beforeEach(async function () {
    modulo = await Test.createTestingModule({
      imports: [
        AlertasModule,
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        PrismaModule,
        AlmacenamientoModule,
        VentasModule,
      ],
    })
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(ALMACENAMIENTO_ARCHIVOS)
      .useValue({})
      .overrideProvider(FIRMA_ARCHIVOS)
      .useValue({})
      .compile();
  });

  it('resuelve el servicio', function () {
    expect(modulo.get<VentasService>(VentasService)).toBeInstanceOf(VentasService);
  });

  it('resuelve el controlador', function () {
    expect(modulo.get<VentasController>(VentasController)).toBeInstanceOf(VentasController);
  });
});
