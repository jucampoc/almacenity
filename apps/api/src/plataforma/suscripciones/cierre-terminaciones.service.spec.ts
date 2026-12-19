import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { VARIABLE_URL_PLATAFORMA } from '../conexion/conexion-plataforma.service';
import {
  CierreTerminacionesService,
  MENSAJE_CIERRE_TERMINACIONES_FALLIDO,
} from './cierre-terminaciones.service';
import { ESPERA_PRIMERA_REVISION_MS, INTERVALO_REVISION_MS } from './revision-periodica';
import type { SuscripcionesPlataformaRepository } from './suscripciones-plataforma.repository';
import {
  SUSPENSION_IMPAGO_DESACTIVADA,
  SuspensionImpagoService,
  VARIABLE_SUSPENSION_IMPAGO,
} from './suspension-impago.service';

function preparar(url: string, interruptor?: string) {
  const repositorio = {
    cerrarTerminaciones: jest.fn().mockResolvedValue(0),
    suspenderPorImpago: jest.fn().mockResolvedValue(0),
    programarAvisos: jest.fn().mockResolvedValue(undefined),
  };
  const variables: Record<string, string | undefined> = {
    [VARIABLE_URL_PLATAFORMA]: url,
    [VARIABLE_SUSPENSION_IMPAGO]: interruptor,
  };
  const dependencias = [
    repositorio as unknown as SuscripcionesPlataformaRepository,
    {
      get: function (variable: string) {
        return variables[variable];
      },
    } as unknown as ConfigService,
  ] as const;
  return {
    repositorio,
    cierre: new CierreTerminacionesService(...dependencias),
    impago: new SuspensionImpagoService(...dependencias),
  };
}

describe('CierreTerminacionesService', function () {
  afterEach(function () {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it.each([
    [undefined, 2],
    ['', 2],
    [SUSPENSION_IMPAGO_DESACTIVADA, 0],
  ])(
    'con SUSPENSION_IMPAGO en %s cierra terminaciones al minuto y cada hora, y la suspensión respeta el interruptor',
    async function (interruptor, suspensiones) {
      jest.useFakeTimers();
      const { repositorio, cierre, impago } = preparar('postgresql://x/y', interruptor);
      cierre.onApplicationBootstrap();
      impago.onApplicationBootstrap();
      await jest.advanceTimersByTimeAsync(ESPERA_PRIMERA_REVISION_MS);
      expect(repositorio.cerrarTerminaciones).toHaveBeenCalledTimes(1);
      await jest.advanceTimersByTimeAsync(INTERVALO_REVISION_MS);
      expect(repositorio.cerrarTerminaciones).toHaveBeenCalledTimes(2);
      expect(repositorio.suspenderPorImpago).toHaveBeenCalledTimes(suspensiones);
      expect(repositorio.programarAvisos).toHaveBeenCalledTimes(suspensiones);
      await cierre.onModuleDestroy();
      await impago.onModuleDestroy();
      await jest.advanceTimersByTimeAsync(2 * INTERVALO_REVISION_MS);
      expect(repositorio.cerrarTerminaciones).toHaveBeenCalledTimes(2);
    },
  );

  it('sin la conexión de plataforma no programa nada', async function () {
    jest.useFakeTimers();
    const { repositorio, cierre } = preparar('');
    cierre.onApplicationBootstrap();
    await jest.advanceTimersByTimeAsync(2 * INTERVALO_REVISION_MS);
    expect(repositorio.cerrarTerminaciones).not.toHaveBeenCalled();
  });

  it('dos revisiones simultáneas comparten la ejecución y solo se registra el total', async function () {
    const registro = jest.spyOn(Logger.prototype, 'log').mockImplementation();
    const { repositorio, cierre } = preparar('postgresql://x/y');
    repositorio.cerrarTerminaciones.mockResolvedValue(2);
    expect(await Promise.all([cierre.revisar(), cierre.revisar()])).toEqual([2, 2]);
    expect(repositorio.cerrarTerminaciones).toHaveBeenCalledTimes(1);
    expect(registro.mock.calls).toEqual([
      ['Suscripciones cerradas al final de su periodo pagado: 2.'],
    ]);
  });

  it('un fallo solo deja un aviso fijo y permite la revisión siguiente', async function () {
    const aviso = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const { repositorio, cierre } = preparar('postgresql://x/y');
    repositorio.cerrarTerminaciones
      .mockRejectedValueOnce(new Error('postgresql://u:clave@h/b'))
      .mockResolvedValueOnce(1);
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
    expect(await cierre.revisar()).toBe(0);
    expect(await cierre.revisar()).toBe(1);
    expect(aviso.mock.calls).toEqual([[MENSAJE_CIERRE_TERMINACIONES_FALLIDO]]);
  });
});
