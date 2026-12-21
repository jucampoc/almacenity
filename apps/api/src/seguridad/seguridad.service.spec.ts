import { AlertasModule } from '../comun/alertas/alertas.module';
import { ConfigModule } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaModule } from '../prisma/prisma.module';
import { PrismaService } from '../prisma/prisma.service';
import { SeguridadController } from './seguridad.controller';
import { SeguridadModule } from './seguridad.module';
import { SeguridadService } from './seguridad.service';


describe('SeguridadModule', function () {
  let modulo: TestingModule;

  beforeEach(async function () {
    modulo = await Test.createTestingModule({
      imports: [
        AlertasModule,
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [
            function () {
              return { JWT_SECRETO: 'secreto-de-prueba', JWT_EXPIRACION: '12h' };
            },
          ],
        }),
        PrismaModule,
        SeguridadModule,
      ],
    })
      .overrideProvider(PrismaService)
      .useValue({})
      .compile();
  });

  it('resuelve el servicio', function () {
    expect(modulo.get<SeguridadService>(SeguridadService)).toBeInstanceOf(SeguridadService);
  });

  it('resuelve el controlador', function () {
    expect(modulo.get<SeguridadController>(SeguridadController)).toBeInstanceOf(
      SeguridadController,
    );
  });
});

