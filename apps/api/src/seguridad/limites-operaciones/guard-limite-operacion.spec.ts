import { ServiceUnavailableException, type ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { ThrottlerException } from '@nestjs/throttler';
import type { AlertasService } from '../../comun/alertas/alertas.service';
import {
  LimiteOperacion,
  OPERACIONES_SENSIBLES,
} from '../../comun/decoradores/limite-operacion.decorator';
import type { AlmacenLimitesPlataforma } from '../../plataforma/limites/almacen-limites';
import { AlmacenLimitesMemoria } from '../../plataforma/limites/almacen-limites-memoria';
import { GuardLimiteOperacion } from './guard-limite-operacion';
import { leerUmbralesOperacion, variableDeOperacion } from './reglas-limites-operaciones';

class Rutas {
  @LimiteOperacion('restablecimiento')
  sensible(this: void) {
    return undefined;
  }

  @LimiteOperacion('mfa')
  otra(this: void) {
    return undefined;
  }

  comun(this: void) {
    return undefined;
  }
}

describe('GuardLimiteOperacion (D210)', function () {
  const alertas = { emitir: jest.fn(), emitirAgrupada: jest.fn() };
  const setHeader = jest.fn();
  let ahora: number;

  function contexto(manejador: () => void, ip = '203.0.113.1'): ExecutionContext {
    return {
      getHandler: function () {
        return manejador;
      },
      getClass: function () {
        return Rutas;
      },
      switchToHttp: function () {
        return {
          getRequest: function () {
            return { ip };
          },
          getResponse: function () {
            return { setHeader };
          },
        };
      },
    } as unknown as ExecutionContext;
  }

  function crear(
    almacen: AlmacenLimitesPlataforma | null,
    valores: Record<string, string> = {
      LIMITE_OPERACION_RESTABLECIMIENTO_POR_MINUTO: '2',
      LIMITE_OPERACION_MFA_POR_MINUTO: '2',
    },
  ) {
    return new GuardLimiteOperacion(
      new Reflector(),
      almacen,
      alertas as unknown as AlertasService,
      new ConfigService(valores),
    );
  }

  beforeEach(function () {
    ahora = 1_000_000;
    setHeader.mockReset();
    alertas.emitirAgrupada.mockReset();
  });

  it('cuenta por operación e IP, responde 429 con Retry-After y se libera al terminar la ventana', async function () {
    const guard = crear(
      new AlmacenLimitesMemoria(function () {
        return ahora;
      }),
    );
    const { sensible, otra } = Rutas.prototype;
    await expect(guard.canActivate(contexto(sensible))).resolves.toBe(true);
    await expect(guard.canActivate(contexto(sensible))).resolves.toBe(true);
    ahora += 15_000;
    await expect(guard.canActivate(contexto(sensible))).rejects.toBeInstanceOf(ThrottlerException);
    expect(setHeader).toHaveBeenCalledWith('Retry-After', '45');
    expect(alertas.emitirAgrupada.mock.calls).toEqual([
      ['limite_operacion_alcanzado', { operacion: 'restablecimiento', umbral: 2 }],
    ]);
    await expect(guard.canActivate(contexto(sensible, '203.0.113.2'))).resolves.toBe(true);
    await expect(guard.canActivate(contexto(otra))).resolves.toBe(true);
    ahora += 45_000;
    await expect(guard.canActivate(contexto(sensible))).resolves.toBe(true);
  });

  it('sin umbral, o en una ruta sin marcar, no toca el almacén', async function () {
    const contar = jest.fn();
    const almacen = { contar } as unknown as AlmacenLimitesPlataforma;
    await expect(crear(almacen, {}).canActivate(contexto(Rutas.prototype.sensible))).resolves.toBe(
      true,
    );
    await expect(crear(almacen).canActivate(contexto(Rutas.prototype.comun))).resolves.toBe(true);
    expect(contar).not.toHaveBeenCalled();
  });

  it.each([
    ['caído', { contar: jest.fn().mockRejectedValue(new Error('postgresql://u:clave@h/b')) }],
    ['ausente', null],
  ])(
    'con el almacén %s responde 503 y avisa sin la IP ni el error',
    async function (_caso, almacen) {
      await expect(
        crear(almacen as unknown as AlmacenLimitesPlataforma | null).canActivate(
          contexto(Rutas.prototype.sensible),
        ),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
      expect(alertas.emitirAgrupada.mock.calls).toEqual([
        ['limitador_no_disponible', { operacion: 'restablecimiento' }],
      ]);
      expect(setHeader).not.toHaveBeenCalled();
    },
  );
});

describe('umbrales por operación', function () {
  const completos = Object.fromEntries(
    OPERACIONES_SENSIBLES.map(function (operacion) {
      return [variableDeOperacion(operacion), '7'];
    }),
  );

  it('fuera de producción son opcionales', function () {
    expect(Object.values(leerUmbralesOperacion(new ConfigService({})))).toEqual(
      Array(OPERACIONES_SENSIBLES.length).fill(null),
    );
  });

  it('en producción son obligatorios: sin uno la api no arranca y lo nombra', function () {
    const { LIMITE_OPERACION_MFA_POR_MINUTO: _mfa, ...resto } = completos;
    expect(_mfa).toBe('7');
    expect(function () {
      leerUmbralesOperacion(new ConfigService({ ...resto, NODE_ENV: 'production' }));
    }).toThrow(/Faltan: LIMITE_OPERACION_MFA_POR_MINUTO\.$/);
    expect(
      leerUmbralesOperacion(new ConfigService({ ...completos, NODE_ENV: 'production' })).mfa,
    ).toBe(7);
  });

  it.each(['0', '-1', '1.5', 'mil'])('no admite %j', function (valor) {
    expect(function () {
      leerUmbralesOperacion(new ConfigService({ LIMITE_OPERACION_MFA_POR_MINUTO: valor }));
    }).toThrow('LIMITE_OPERACION_MFA_POR_MINUTO');
  });
});
