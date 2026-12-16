import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FALLOS_POR_CUENTA } from '../../seguridad/limites-cuentas/reglas-limites-cuentas';
import {
  bloqueoDeAvisos,
  claveDeEntrega,
  esperaDeReintentoMs,
  exigeRevision,
  ESPERAS_INICIALES_AVISOS,
  leerAvisosPorMinuto,
  leerEsperasAvisos,
  maximoIntentosAviso,
  MENSAJE_AVISOS_POR_MINUTO_NO_VALIDOS,
  MENSAJE_ESPERAS_AVISOS_NO_VALIDAS,
} from './reglas-avisos-vinculo';
import {
  plazoDelProveedorMs,
  RETRY_AFTER_REPRESENTABLE_S,
} from '../../comun/correo/correo-transaccional';

const ESPERAS = [60_000, 300_000, 900_000, 3_600_000, 21_600_000];

describe('cupo de avisos por minuto (D204)', function () {
  it.each([
    [undefined, 20],
    ['', 20],
    ['1', 1],
    [' 45 ', 45],
    ['1000', 1000],
  ])('%j permite %i', function (valor, maximo) {
    expect(leerAvisosPorMinuto(valor)).toBe(maximo);
  });

  it.each(['0', '-1', '1.5', '1001', '1e3', 'muchos'])('rechaza %j', function (valor) {
    expect(function () {
      leerAvisosPorMinuto(valor);
    }).toThrow(MENSAJE_AVISOS_POR_MINUTO_NO_VALIDOS);
  });
});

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
      expect(esperaDeReintentoMs(ESPERAS, indice + 1, 0)).toBe(espera);
      expect(esperaDeReintentoMs(ESPERAS, indice + 1, 0.5)).toBeCloseTo(espera * 1.1, -1);
      const maxima = esperaDeReintentoMs(ESPERAS, indice + 1, 0.999);
      expect(maxima).toBeGreaterThan(espera);
      expect(maxima).toBeLessThanOrEqual(espera * 1.2);
    }
  });

  it.each([
    [0.5, 500],
    [600, 600_000],
    [86_400, 86_400_000],
    [31_536_001, 31_536_001_000],
    [Infinity, RETRY_AFTER_REPRESENTABLE_S * 1000],
    [0, null],
    [-5, null],
    [NaN, null],
    [undefined, null],
  ])('un Retry-After de %s segundos pide %s ms', function (segundos, plazo) {
    expect(plazoDelProveedorMs(segundos)).toBe(plazo);
  });

  it.each([
    [null, false],
    [60_000, false],
    [86_400_000, false],
    [86_400_001, true],
  ])('un plazo de %s ms exige revisión: %s (D198)', function (plazo, revisar) {
    expect(exigeRevision(plazo)).toBe(revisar);
  });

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
