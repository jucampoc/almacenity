import { Test, TestingModule } from '@nestjs/testing';
import { PrismaModule } from '../prisma/prisma.module';
import { PrismaService } from '../prisma/prisma.service';
import { VentasController } from './ventas.controller';
import { VentasModule } from './ventas.module';
import { VentasService } from './ventas.service';

describe('VentasModule', function () {
  let modulo: TestingModule;

  beforeEach(async function () {
    modulo = await Test.createTestingModule({
      imports: [PrismaModule, VentasModule],
    })
      .overrideProvider(PrismaService)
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
