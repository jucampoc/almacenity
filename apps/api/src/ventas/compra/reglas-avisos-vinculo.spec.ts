import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FALLOS_POR_CUENTA } from '../../seguridad/limites-cuentas/reglas-limites-cuentas';
import {
  bloqueoDeAvisos,
  claveDeEntrega,
  esperaDeReintentoMs,
  ESPERAS_INICIALES_AVISOS,
  leerEsperasAvisos,
  maximoIntentosAviso,
  MENSAJE_ESPERAS_AVISOS_NO_VALIDAS,
  RETRY_AFTER_MAXIMO_S,
} from './reglas-avisos-vinculo';

const ESPERAS = [60_000, 300_000, 900_000, 3_600_000, 21_600_000];

describe('esperas de los avisos de vinculación (D186, D187, D189, D193)', function () {
  it('sin configurar no inventa valores', function () {
    expect(leerEsperasAvisos(undefined)).toBeNull();
    expect(leerEsperasAvisos('  ')).toBeNull();
  });

  it('el calendario aprobado es válido y es el de .env.example', function () {
    expect(leerEsperasAvisos(ESPERAS_INICIALES_AVISOS)).toEqual(ESPERAS);
    expect(readFileSync(join(__dirname, '../../../.env.example'), 'utf8')).toContain(
      `AVISOS_VINCULO_ESPERAS_SEGUNDOS="${ESPERAS_INICIALES_AVISOS}"`,
    );
  });

  it('admite otro calendario sin cambiar el código', function () {
    expect(leerEsperasAvisos('60, 120,21600')).toEqual([60_000, 120_000, 21_600_000]);
  });

  it.each([
    '59',
    '21601',
    '86400',
    '60,300,900,3600,21600,21600',
    '120,60',
    '60,',
    'abc',
    '60.5',
    '-60',
    Array(6).fill('60').join(','),
  ])('rechaza "%s"', function (valor) {
    expect(function () {
      leerEsperasAvisos(valor);
    }).toThrow(MENSAJE_ESPERAS_AVISOS_NO_VALIDAS);
  });

  it('los intentos salen del calendario y no de los fallos de verificación de D80', function () {
    expect(maximoIntentosAviso(ESPERAS)).toBe(6);
    expect(maximoIntentosAviso([60_000])).toBe(2);
    expect(FALLOS_POR_CUENTA).toBe(5);
    expect(readFileSync(join(__dirname, 'reglas-avisos-vinculo.ts'), 'utf8')).not.toContain(
      'limites-cuentas',
    );
  });

  it('cada espera sigue la secuencia, con una variación que solo la alarga hasta un 20 %', function () {
    for (const [indice, espera] of ESPERAS.entries()) {
      expect(esperaDeReintentoMs(ESPERAS, indice + 1, undefined, 0)).toBe(espera);
      expect(esperaDeReintentoMs(ESPERAS, indice + 1, undefined, 0.5)).toBeCloseTo(
        espera * 1.1,
        -1,
      );
      const maxima = esperaDeReintentoMs(ESPERAS, indice + 1, undefined, 0.999);
      expect(maxima).toBeGreaterThan(espera);
      expect(maxima).toBeLessThanOrEqual(espera * 1.2);
    }
  });

  it('respeta Retry-After si es mayor que la espera ya variada, y lo ignora si es menor', function () {
    expect(esperaDeReintentoMs(ESPERAS, 1, 600, 0)).toBe(600_000);
    expect(esperaDeReintentoMs(ESPERAS, 1, 600, 0.5)).toBe(600_000);
    expect(esperaDeReintentoMs(ESPERAS, 1, 61, 0.5)).toBe(66_000);
    expect(esperaDeReintentoMs(ESPERAS, 2, 10, 0)).toBe(300_000);
    expect(esperaDeReintentoMs(ESPERAS, 5, 86_400, 0)).toBe(86_400_000);
  });

  it.each([NaN, Infinity, -5, RETRY_AFTER_MAXIMO_S + 1])(
    'un Retry-After de %s no altera la espera',
    function (segundos) {
      expect(esperaDeReintentoMs(ESPERAS, 1, segundos, 0)).toBe(60_000);
    },
  );

  it('la clave de entrega es estable dentro de la generación y cambia en la siguiente', function () {
    expect(claveDeEntrega('aviso', 1)).toBe(claveDeEntrega('aviso', 1));
    expect(claveDeEntrega('aviso', 2)).not.toBe(claveDeEntrega('aviso', 1));
  });

  it('el bloqueo distingue el calendario del canal', function () {
    expect(bloqueoDeAvisos(null, true)).toBe('sin_calendario');
    expect(bloqueoDeAvisos(ESPERAS, false)).toBe('sin_canal');
    expect(bloqueoDeAvisos(ESPERAS, true)).toBeNull();
  });
});
