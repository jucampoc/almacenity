import { Logger } from '@nestjs/common';
import { AlertasService, INTERVALO_ALERTAS_AGRUPADAS_MS } from './alertas.service';

describe('AlertasService', function () {
  let lineas: Record<string, unknown>[];

  beforeEach(function () {
    lineas = [];
    jest.useFakeTimers();
    jest.spyOn(Logger.prototype, 'error').mockImplementation(function (linea: unknown) {
      lineas.push(JSON.parse(linea as string) as Record<string, unknown>);
    });
  });

  afterEach(function () {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('cada alerta es una línea JSON con su evento y su fecha', function () {
    new AlertasService().emitir('auditoria_no_registrada', { accion: 'cierre_aviso' });
    expect(lineas).toEqual([
      {
        alerta: 'auditoria_no_registrada',
        accion: 'cierre_aviso',
        fecha: expect.any(String) as string,
      },
    ]);
  });

  it('las agrupadas salen una vez por minuto y la siguiente dice cuántas se omitieron', function () {
    const alertas = new AlertasService();
    for (let vez = 0; vez < 5; vez += 1) {
      alertas.emitirAgrupada('limitador_no_disponible', { operacion: 'mfa' });
    }
    alertas.emitirAgrupada('limitador_no_disponible', { operacion: 'registro' });
    expect(lineas).toHaveLength(2);
    jest.advanceTimersByTime(INTERVALO_ALERTAS_AGRUPADAS_MS);
    alertas.emitirAgrupada('limitador_no_disponible', { operacion: 'mfa' });
    expect(lineas[2]).toMatchObject({ operacion: 'mfa', omitidasAntes: 4 });
  });
});
