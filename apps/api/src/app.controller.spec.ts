import { ServiceUnavailableException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaService } from './prisma/prisma.service';

describe('AppController', function () {
  let controlador: AppController;
  const consultaSimulada = jest.fn();
  const prismaSimulado = {
    $queryRaw: consultaSimulada,
    fueraDeEmpresa: jest.fn(function (
      _motivo: string,
      operacion: (cliente: { $queryRaw: jest.Mock }) => unknown,
    ): unknown {
      return operacion({ $queryRaw: consultaSimulada });
    }),
  };

  beforeEach(async function () {
    prismaSimulado.$queryRaw.mockReset();
    const modulo: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [AppService, { provide: PrismaService, useValue: prismaSimulado }],
    }).compile();

    controlador = modulo.get<AppController>(AppController);
  });

  describe('salud', function () {
    it('devuelve estado ok y base de datos conectada', async function () {
      prismaSimulado.$queryRaw.mockResolvedValue([{ '?column?': 1 }]);

      await expect(controlador.consultarSalud()).resolves.toMatchObject({
        estado: 'ok',
        baseDatos: 'conectada',
      });
    });

    it('propaga el 503 cuando la base de datos falla', async function () {
      prismaSimulado.$queryRaw.mockRejectedValue(new Error('sin conexion'));

      await expect(controlador.consultarSalud()).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
    });
  });
});
