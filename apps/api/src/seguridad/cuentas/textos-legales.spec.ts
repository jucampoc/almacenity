import {
  leerTextoPromociones,
  leerTextosLegales,
  MENSAJE_PROMOCIONES_INCOMPLETAS,
  MENSAJE_TEXTO_LEGAL_INVALIDO,
  MENSAJE_TEXTOS_LEGALES_INCOMPLETOS,
} from './textos-legales';

const COMPLETOS: Record<string, string> = {
  CUENTAS_TERMINOS_VERSION: 'prueba-terminos-1',
  CUENTAS_TERMINOS_URL: 'https://textos.ejemplo.test/terminos',
  CUENTAS_AVISO_TRATAMIENTO_VERSION: 'prueba-aviso-1',
  CUENTAS_AVISO_TRATAMIENTO_URL: 'https://textos.ejemplo.test/aviso',
};

function lector(valores: Record<string, string | undefined>) {
  return function (variable: string) {
    return valores[variable];
  };
}

describe('leerTextosLegales (D138, D140, D150)', function () {
  it('sin ninguna variable no hay textos y la activación queda bloqueada', function () {
    expect(leerTextosLegales(lector({}), false)).toBeNull();
    expect(
      leerTextosLegales(lector({ CUENTAS_TERMINOS_VERSION: '', CUENTAS_TERMINOS_URL: '' }), true),
    ).toBeNull();
  });

  it('devuelve las versiones y las direcciones configuradas, sin inventar textos', function () {
    expect(leerTextosLegales(lector(COMPLETOS), true)).toEqual([
      {
        finalidad: 'terminos',
        version: 'prueba-terminos-1',
        url: 'https://textos.ejemplo.test/terminos',
      },
      {
        finalidad: 'aviso_tratamiento',
        version: 'prueba-aviso-1',
        url: 'https://textos.ejemplo.test/aviso',
      },
    ]);
  });

  it.each(Object.keys(COMPLETOS))('falla al arrancar si falta solo %s', function (variable) {
    expect(function () {
      leerTextosLegales(lector({ ...COMPLETOS, [variable]: '' }), false);
    }).toThrow(MENSAJE_TEXTOS_LEGALES_INCOMPLETOS);
  });

  it.each([
    ['una versión con espacios al borde', { CUENTAS_TERMINOS_VERSION: ' v1' }, false],
    ['una versión de más de 100 caracteres', { CUENTAS_TERMINOS_VERSION: 'v'.repeat(101) }, false],
    ['una URL que no es URL', { CUENTAS_TERMINOS_URL: 'terminos' }, false],
    ['otro esquema', { CUENTAS_TERMINOS_URL: 'ftp://textos.ejemplo.test/t' }, false],
    ['http en producción', { CUENTAS_AVISO_TRATAMIENTO_URL: 'http://textos.ejemplo.test/a' }, true],
  ])('rechaza %s', function (_caso, cambios, produccion) {
    expect(function () {
      leerTextosLegales(lector({ ...COMPLETOS, ...cambios }), produccion);
    }).toThrow(MENSAJE_TEXTO_LEGAL_INVALIDO);
  });

  it('admite http fuera de producción', function () {
    const textos = leerTextosLegales(
      lector({ ...COMPLETOS, CUENTAS_TERMINOS_URL: 'http://localhost:5173/terminos' }),
      false,
    );
    expect(textos?.[0].url).toBe('http://localhost:5173/terminos');
  });
});

describe('leerTextoPromociones', function () {
  function lector(valores: Record<string, string>) {
    return function (variable: string) {
      return valores[variable];
    };
  }

  it('sin variables no ofrece promociones', function () {
    expect(leerTextoPromociones(lector({}), true)).toBeNull();
  });

  it('con versión y URL ofrece el canal correo', function () {
    expect(
      leerTextoPromociones(
        lector({
          CUENTAS_PROMOCIONES_CORREO_VERSION: 'p1',
          CUENTAS_PROMOCIONES_CORREO_URL: 'https://x.test/p',
        }),
        true,
      ),
    ).toEqual({ canal: 'correo', version: 'p1', url: 'https://x.test/p' });
  });

  it('rechaza configuraciones incompletas o inválidas', function () {
    expect(function () {
      leerTextoPromociones(lector({ CUENTAS_PROMOCIONES_CORREO_VERSION: 'p1' }), false);
    }).toThrow(MENSAJE_PROMOCIONES_INCOMPLETAS);
    expect(function () {
      leerTextoPromociones(
        lector({
          CUENTAS_PROMOCIONES_CORREO_VERSION: 'p1',
          CUENTAS_PROMOCIONES_CORREO_URL: 'http://x.test/p',
        }),
        true,
      );
    }).toThrow(MENSAJE_TEXTO_LEGAL_INVALIDO);
  });
});
