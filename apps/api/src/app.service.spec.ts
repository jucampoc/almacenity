import { ServiceUnavailableException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AppService } from './app.service';
import { PrismaService } from './prisma/prisma.service';

describe('AppService', function () {
  let servicio: AppService;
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
      providers: [AppService, { provide: PrismaService, useValue: prismaSimulado }],
    }).compile();

    servicio = modulo.get<AppService>(AppService);
  });

  it('responde ok cuando la base de datos contesta', async function () {
    prismaSimulado.$queryRaw.mockResolvedValue([{ '?column?': 1 }]);

    const respuesta = await servicio.consultarSalud();

    expect(respuesta.estado).toBe('ok');
    expect(respuesta.baseDatos).toBe('conectada');
    expect(new Date(respuesta.fecha).toISOString()).toBe(respuesta.fecha);
  });

  it('lanza 503 cuando la base de datos falla', async function () {
    prismaSimulado.$queryRaw.mockRejectedValue(new Error('sin conexion'));

    const error: unknown = await servicio.consultarSalud().catch(function (motivo: unknown) {
      return motivo;
    });

    expect(error).toBeInstanceOf(ServiceUnavailableException);
    expect((error as ServiceUnavailableException).getStatus()).toBe(503);
    expect((error as ServiceUnavailableException).getResponse()).toEqual({
      estado: 'error',
      baseDatos: 'desconectada',
    });
  });
});
