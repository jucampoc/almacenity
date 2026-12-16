import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AlmacenLimitesPlataforma } from '../../plataforma/limites/almacen-limites';
import type { PrismaService } from '../../prisma/prisma.service';
import { SaludController } from './salud.controller';
import { SaludService, VIGENCIA_DISPONIBILIDAD_MS } from './salud.service';

const NUNCA = new Promise(function () {
  return undefined;
});

describe('salud (D220)', function () {
  const fueraDeEmpresa = jest.fn();
  const consultar = jest.fn();
  let servicio: SaludService;

  beforeEach(function () {
    jest.useFakeTimers();
    fueraDeEmpresa.mockReset().mockResolvedValue([]);
    consultar.mockReset().mockResolvedValue({});
    servicio = new SaludService(
      { fueraDeEmpresa } as unknown as PrismaService,
      { consultar } as unknown as AlmacenLimitesPlataforma,
      new ConfigService({ LIMITES_ESPERA_OPERACION_MS: '1000' }),
    );
  });

  afterEach(function () {
    jest.useRealTimers();
  });

  it('la vida no consulta ninguna dependencia', function () {
    expect(new SaludController(servicio).vida()).toEqual({ estado: 'vivo' });
    expect(fueraDeEmpresa).not.toHaveBeenCalled();
    expect(consultar).not.toHaveBeenCalled();
  });

  it('la disponibilidad comprueba las dos dependencias y agrupa las preguntas seguidas', async function () {
    const respuestas = await Promise.all([servicio.disponibilidad(), servicio.disponibilidad()]);
    expect(respuestas[1]).toEqual({
      estado: 'disponible',
      dependencias: { baseDatos: 'disponible', limites: 'disponible' },
    });
    expect(fueraDeEmpresa).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(VIGENCIA_DISPONIBILIDAD_MS);
    await servicio.disponibilidad();
    expect(fueraDeEmpresa).toHaveBeenCalledTimes(2);
  });

  it('dice cuál falló, sin el error', async function () {
    consultar.mockRejectedValue(new Error('postgresql://u:clave@h/b'));
    const error: unknown = await servicio.disponibilidad().catch(function (fallo: unknown) {
      return fallo;
    });
    expect(error).toBeInstanceOf(ServiceUnavailableException);
    expect((error as ServiceUnavailableException).getResponse()).toEqual({
      estado: 'no_disponible',
      dependencias: { baseDatos: 'disponible', limites: 'no_disponible' },
    });
  });

  it('una dependencia que no contesta responde a tiempo y no acumula consultas', async function () {
    fueraDeEmpresa.mockReturnValue(NUNCA);
    for (let vez = 0; vez < 3; vez += 1) {
      const pedida = expect(servicio.disponibilidad()).rejects.toMatchObject({ status: 503 });
      await jest.advanceTimersByTimeAsync(1000);
      await pedida;
      await jest.advanceTimersByTimeAsync(VIGENCIA_DISPONIBILIDAD_MS);
    }
    expect(fueraDeEmpresa).toHaveBeenCalledTimes(1);
    expect(consultar).toHaveBeenCalledTimes(3);
  });
});
