import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { VARIABLE_URL_PLATAFORMA } from '../conexion/conexion-plataforma.service';
import type { SuscripcionesPlataformaRepository } from './suscripciones-plataforma.repository';
import {
  ESPERA_PRIMERA_REVISION_IMPAGO_MS,
  INTERVALO_REVISION_IMPAGO_MS,
  MENSAJE_AVISOS_SIN_PROGRAMAR,
  MENSAJE_REVISION_IMPAGO_FALLIDA,
  SUSPENSION_IMPAGO_DESACTIVADA,
  SuspensionImpagoService,
  VARIABLE_SUSPENSION_IMPAGO,
} from './suspension-impago.service';

function preparar(
  suspenderPorImpago: jest.Mock,
  url = 'postgresql://x/y',
  interruptor?: string,
  programarAvisos = jest.fn().mockResolvedValue(undefined),
) {
  const variables: Record<string, string | undefined> = {
    [VARIABLE_URL_PLATAFORMA]: url,
    [VARIABLE_SUSPENSION_IMPAGO]: interruptor,
  };
  return new SuspensionImpagoService(
    { suspenderPorImpago, programarAvisos } as unknown as SuscripcionesPlataformaRepository,
    {
      get: function (variable: string) {
        return variables[variable];
      },
    } as unknown as ConfigService,
  );
}

describe('SuspensionImpagoService', function () {
  afterEach(function () {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('revisa al minuto y luego cada hora, y deja de hacerlo al cerrar', async function () {
    jest.useFakeTimers();
    const revision = jest.fn().mockResolvedValue(0);
    const servicio = preparar(revision);
    servicio.onApplicationBootstrap();
    await jest.advanceTimersByTimeAsync(ESPERA_PRIMERA_REVISION_IMPAGO_MS);
    expect(revision).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(INTERVALO_REVISION_IMPAGO_MS);
    expect(revision).toHaveBeenCalledTimes(2);
    await servicio.onModuleDestroy();
    await jest.advanceTimersByTimeAsync(2 * INTERVALO_REVISION_IMPAGO_MS);
    expect(revision).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['', undefined],
    ['postgresql://x/y', SUSPENSION_IMPAGO_DESACTIVADA],
  ])('con la conexión "%s" y el interruptor %s no programa nada', async function (url, valor) {
    jest.useFakeTimers();
    const revision = jest.fn();
    preparar(revision, url, valor).onApplicationBootstrap();
    await jest.advanceTimersByTimeAsync(2 * INTERVALO_REVISION_IMPAGO_MS);
    expect(revision).not.toHaveBeenCalled();
  });

  it('dos revisiones simultáneas comparten la ejecución y solo se registra el total', async function () {
    const registro = jest.spyOn(Logger.prototype, 'log').mockImplementation();
    const revision = jest.fn().mockResolvedValue(2);
    const servicio = preparar(revision);
    expect(await Promise.all([servicio.revisar(), servicio.revisar()])).toEqual([2, 2]);
    expect(revision).toHaveBeenCalledTimes(1);
    expect(registro.mock.calls).toEqual([['Empresas suspendidas automáticamente por impago: 2.']]);
  });

  it('un fallo solo deja un aviso fijo y permite la revisión siguiente', async function () {
    const aviso = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const revision = jest
      .fn()
      .mockRejectedValueOnce(new Error('postgresql://u:clave@h/b'))
      .mockResolvedValueOnce(0);
    const servicio = preparar(revision);
    expect(await servicio.revisar()).toBe(0);
    expect(await servicio.revisar()).toBe(0);
    expect(aviso.mock.calls).toEqual([[MENSAJE_REVISION_IMPAGO_FALLIDA]]);
  });

  it('programa los avisos antes de suspender y un fallo suyo no impide suspender', async function () {
    const aviso = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const orden: string[] = [];
    const servicio = preparar(
      jest.fn(function () {
        orden.push('suspender');
        return Promise.resolve(0);
      }),
      undefined,
      undefined,
      jest.fn(function () {
        orden.push('avisar');
        return Promise.reject(new Error('postgresql://u:clave@h/b'));
      }),
    );
    await servicio.revisar();
    expect(orden).toEqual(['avisar', 'suspender']);
    expect(aviso.mock.calls).toEqual([[MENSAJE_AVISOS_SIN_PROGRAMAR]]);
  });
});
