import { ConfigService } from '@nestjs/config';
import {
  leerProxiesConfiables,
  MENSAJE_PROXIES_EN_PRODUCCION,
  MENSAJE_PROXIES_NO_VALIDOS,
} from './proxies-confiables';

function leer(valor: string | undefined, entorno = 'development') {
  return leerProxiesConfiables(new ConfigService({ CONFIAR_PROXY: valor, NODE_ENV: entorno }));
}

describe('proxies de confianza (D216)', function () {
  it.each([
    [undefined, 0],
    ['', 0],
    ['0', 0],
    ['1', 1],
    ['loopback', ['loopback']],
    [' 10.0.0.5 , 172.18.0.0/16,fd00::/8 ', ['10.0.0.5', '172.18.0.0/16', 'fd00::/8']],
  ])('fuera de producción lee %j', function (valor, esperado) {
    expect(leer(valor)).toEqual(esperado);
  });

  it.each([
    'true',
    '0.0.0.0/0',
    '::/0',
    '10.0.0.0/33',
    '10.0.0.1,',
    'proxy.interno',
    '1.2.3.4/8/8',
  ])('rechaza %j', function (valor) {
    expect(function () {
      leer(valor);
    }).toThrow(MENSAJE_PROXIES_NO_VALIDOS);
  });

  it('en producción exige decirlo: 0 o una lista, nunca un número de saltos', function () {
    for (const valor of [undefined, '', '1', '2']) {
      expect(function () {
        leer(valor, 'production');
      }).toThrow(MENSAJE_PROXIES_EN_PRODUCCION);
    }
    expect(leer('0', 'production')).toBe(0);
    expect(leer('loopback', 'production')).toEqual(['loopback']);
  });
});
