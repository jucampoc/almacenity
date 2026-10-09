import { Test, TestingModule } from '@nestjs/testing';
import { PrismaModule } from '../prisma/prisma.module';
import { PrismaService } from '../prisma/prisma.service';
import { FinanzasController } from './finanzas.controller';
import { FinanzasModule } from './finanzas.module';
import { FinanzasService } from './finanzas.service';

describe('FinanzasModule', function () {
  let modulo: TestingModule;

  beforeEach(async function () {
    modulo = await Test.createTestingModule({
      imports: [PrismaModule, FinanzasModule],
    })
      .overrideProvider(PrismaService)
      .useValue({})
      .compile();
  });

  it('resuelve el servicio', function () {
    expect(modulo.get<FinanzasService>(FinanzasService)).toBeInstanceOf(FinanzasService);
  });

  it('resuelve el controlador', function () {
    expect(modulo.get<FinanzasController>(FinanzasController)).toBeInstanceOf(FinanzasController);
  });
});
