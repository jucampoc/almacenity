import { randomBytes } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import {
  leerClavesLimites,
  MENSAJE_CLAVES_ANTERIORES_INVALIDAS,
  SIN_CLAVES,
} from './huella-claves';

const [A, B, C, D, E] = Array.from({ length: 5 }, function () {
  return randomBytes(32).toString('base64');
});

function leer(activa: string, anteriores = '', entorno = 'development') {
  return leerClavesLimites(
    new ConfigService({
      LIMITES_CLAVE: activa,
      LIMITES_CLAVES_ANTERIORES: anteriores,
      NODE_ENV: entorno,
    }),
  );
}

describe('claves de los límites (D221)', function () {
  it('sin claves el entorno local sigue funcionando, y con solo LIMITES_CLAVE también producción', function () {
    expect(leer('')).toEqual(SIN_CLAVES);
    const { activa, anteriores } = leer(A, '', 'production');
    expect(activa?.secreto.toString('base64')).toBe(A);
    expect(anteriores).toEqual([]);
  });

  it('el identificador distingue las claves, es estable y no las revela', function () {
    const { activa, anteriores } = leer(A, ` ${B} , ${C} `);
    const ids = [activa, ...anteriores].map(function (clave) {
      return clave?.id ?? '';
    });
    expect(new Set(ids).size).toBe(3);
    expect(leer(B).activa?.id).toBe(ids[1]);
    for (const id of ids) {
      expect(id).toMatch(/^[0-9a-f]{16}$/);
      expect(Buffer.from(A, 'base64').toString('hex')).not.toContain(id);
    }
  });

  it.each([
    ['repetida', A, A],
    ['repetida entre sí', A, `${B},${B}`],
    ['corta', A, 'corta'],
    ['vacía', A, `${B},`],
    ['de más', A, `${B},${C},${D},${E}`],
    ['sin una activa', '', B],
  ])(
    'rechaza una clave anterior %s, sin escribirla en el error',
    function (_caso, activa, anteriores) {
      expect(function () {
        leer(activa, anteriores);
      }).toThrow(MENSAJE_CLAVES_ANTERIORES_INVALIDAS);
      expect(MENSAJE_CLAVES_ANTERIORES_INVALIDAS).not.toContain(anteriores);
    },
  );
});
