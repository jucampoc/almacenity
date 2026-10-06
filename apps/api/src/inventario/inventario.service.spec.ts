import { Test, TestingModule } from '@nestjs/testing';
import { PrismaModule } from '../prisma/prisma.module';
import { PrismaService } from '../prisma/prisma.service';
import { InventarioController } from './inventario.controller';
import { InventarioModule } from './inventario.module';
import { InventarioService } from './inventario.service';

describe('InventarioModule', function () {
  let modulo: TestingModule;

  beforeEach(async function () {
    modulo = await Test.createTestingModule({
      imports: [PrismaModule, InventarioModule],
    })
      .overrideProvider(PrismaService)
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
