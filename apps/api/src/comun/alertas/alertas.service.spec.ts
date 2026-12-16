import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { crearDestinoAlertas, MENSAJE_DESTINO_DESCONOCIDO } from './destino-alertas';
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

  describe('destino externo (D219)', function () {
    const entornoOriginal = process.env.NODE_ENV;

    afterEach(function () {
      process.env.NODE_ENV = entornoOriginal;
    });

    async function vaciar() {
      for (let vez = 0; vez < 5; vez += 1) {
        await Promise.resolve();
      }
    }

    it('entrega la misma alerta que escribe, sin esperar a que el destino responda', function () {
      const entregar = jest.fn().mockReturnValue(
        new Promise(function () {
          return undefined;
        }),
      );
      new AlertasService({ entregar }).emitir('auditoria_no_registrada', {
        accion: 'cierre_aviso',
      });
      expect(entregar.mock.calls).toEqual([[lineas[0]]]);
    });

    it.each([
      [
        'rechaza',
        function () {
          return Promise.reject(new Error('https://destino.test/?clave=secreta ana@x.test'));
        },
      ],
      [
        'lanza',
        function () {
          throw new Error('https://destino.test/?clave=secreta ana@x.test');
        },
      ],
    ])(
      'si el destino %s lo dice una vez, sin el error ni volver a intentarlo',
      async function (_caso, fallo) {
        const entregar = jest.fn().mockImplementation(fallo);
        new AlertasService({ entregar }).emitir('limitador_no_disponible', { operacion: 'mfa' });
        await vaciar();
        expect(entregar).toHaveBeenCalledTimes(1);
        expect(lineas).toHaveLength(2);
        expect(lineas[1]).toEqual({
          alerta: 'alerta_no_entregada',
          evento: 'limitador_no_disponible',
          fecha: expect.any(String) as string,
        });
      },
    );

    it('en producción avisa al arrancar de que no hay destino, y no admite uno que no existe', function () {
      new AlertasService().onApplicationBootstrap();
      expect(lineas).toEqual([]);
      process.env.NODE_ENV = 'production';
      new AlertasService().onApplicationBootstrap();
      expect(lineas).toMatchObject([{ alerta: 'sin_destino_externo' }]);
      expect(crearDestinoAlertas(new ConfigService({}))).toBeNull();
      expect(function () {
        crearDestinoAlertas(new ConfigService({ ALERTAS_DESTINO: 'correo' }));
      }).toThrow(MENSAJE_DESTINO_DESCONOCIDO);
    });
  });
});
