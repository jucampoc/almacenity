import {
  leerEsperasAvisos,
  MAXIMO_INTENTOS_AVISO,
  MENSAJE_ESPERAS_AVISOS_NO_VALIDAS,
} from './reglas-avisos-vinculo';

describe('esperas de los avisos de vinculación (D80, D142, D185)', function () {
  it('sin configurar no inventa valores', function () {
    expect(leerEsperasAvisos(undefined)).toBeNull();
    expect(leerEsperasAvisos('  ')).toBeNull();
  });

  it('acepta una progresión dentro de los límites', function () {
    expect(leerEsperasAvisos('60, 120,300,900')).toEqual([60_000, 120_000, 300_000, 900_000]);
    expect(leerEsperasAvisos('60')).toEqual([60_000]);
  });

  it.each(['59', '901', '43200', '120,60', '60,', 'abc', '60.5', '-60', '60,60,60,60,60'])(
    'rechaza "%s"',
    function (valor) {
      expect(function () {
        leerEsperasAvisos(valor);
      }).toThrow(MENSAJE_ESPERAS_AVISOS_NO_VALIDAS);
    },
  );

  it('admite los mismos cinco intentos de D80', function () {
    expect(MAXIMO_INTENTOS_AVISO).toBe(5);
  });
});
