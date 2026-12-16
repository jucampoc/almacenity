import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AlmacenLimitesMemoria } from '../../plataforma/limites/almacen-limites-memoria';
import type { AlmacenLimitesPlataforma } from '../../plataforma/limites/almacen-limites';
import type { AlertasService } from '../alertas/alertas.service';
import {
  AlmacenSolicitudesCompartido,
  generalCompartido,
  MENSAJE_ALMACEN_GENERAL_INVALIDO,
  MENSAJE_GENERAL_EN_MEMORIA,
} from './almacen-solicitudes';

describe('límite general compartido (D217)', function () {
  const alertas = { emitirAgrupada: jest.fn() } as unknown as AlertasService;

  it('en desarrollo sigue en memoria; en producción siempre se comparte', function () {
    function leer(valores: Record<string, string>) {
      return generalCompartido(new ConfigService(valores));
    }
    expect(leer({})).toBe(false);
    expect(leer({ LIMITE_GENERAL_ALMACEN: 'postgresql' })).toBe(true);
    expect(leer({ NODE_ENV: 'production' })).toBe(true);
    expect(function () {
      leer({ NODE_ENV: 'production', LIMITE_GENERAL_ALMACEN: 'memoria' });
    }).toThrow(MENSAJE_GENERAL_EN_MEMORIA);
    expect(function () {
      leer({ LIMITE_GENERAL_ALMACEN: 'redis' });
    }).toThrow(MENSAJE_ALMACEN_GENERAL_INVALIDO);
  });

  it('bloquea al pasar el límite y dice cuánto falta', async function () {
    const almacen = new AlmacenSolicitudesCompartido(new AlmacenLimitesMemoria(), alertas);
    await almacen.increment('ip', 60_000, 1, 60_000, 'general');
    expect(await almacen.increment('ip', 60_000, 1, 60_000, 'general')).toEqual({
      totalHits: 2,
      timeToExpire: 60,
      isBlocked: true,
      timeToBlockExpire: 60,
    });
    expect((await almacen.increment('ip', 60_000, 1, 60_000, 'publico')).isBlocked).toBe(false);
  });

  it('si el almacén falla responde 503 y avisa sin la clave', async function () {
    const caido = {
      contar: jest.fn().mockRejectedValue(new Error('postgresql://u:clave@h/b')),
    } as unknown as AlmacenLimitesPlataforma;
    await expect(
      new AlmacenSolicitudesCompartido(caido, alertas).increment(
        '203.0.113.1',
        60_000,
        1,
        60_000,
        'general',
      ),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect((alertas.emitirAgrupada as jest.Mock).mock.calls).toEqual([
      ['limitador_no_disponible', { limite: 'general' }],
    ]);
  });
});
