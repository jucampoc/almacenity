import { ConfigModule } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { ALMACENAMIENTO_ARCHIVOS } from '../comun/almacenamiento/almacenamiento-archivos';
import { AlmacenamientoModule } from '../comun/almacenamiento/almacenamiento.module';
import { FIRMA_ARCHIVOS } from '../comun/almacenamiento/firma-archivos';
import { PrismaModule } from '../prisma/prisma.module';
import { PrismaService } from '../prisma/prisma.service';
import { InventarioController } from './inventario.controller';
import { InventarioModule } from './inventario.module';
import { InventarioService } from './inventario.service';

describe('InventarioModule', function () {
  let modulo: TestingModule;

  beforeEach(async function () {
    modulo = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        PrismaModule,
        AlmacenamientoModule,
        InventarioModule,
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
    expect(modulo.get<InventarioService>(InventarioService)).toBeInstanceOf(InventarioService);
  });

  it('resuelve el controlador', function () {
    expect(modulo.get<InventarioController>(InventarioController)).toBeInstanceOf(
      InventarioController,
    );
  });
});
