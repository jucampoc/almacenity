import {
  errorFechaHecho,
  instanteDeCampo,
  MENSAJE_FECHA_ANTERIOR,
  MENSAJE_FECHA_FUTURA,
  MENSAJE_FECHA_OBLIGATORIA,
  valorCampoFechaHora,
} from './fechaHecho';

const AHORA = new Date('2026-11-20T15:45:30.000Z');

describe('fecha del hecho', function () {
  it('muestra el instante en la hora de Bogotá con precisión de minuto', function () {
    expect(valorCampoFechaHora(AHORA)).toBe('2026-11-20T10:45');
    expect(valorCampoFechaHora(new Date('2026-11-20T03:05:00.000Z'))).toBe('2026-11-19T22:05');
  });

  it('interpreta el campo en la hora de Bogotá', function () {
    expect(instanteDeCampo('2026-11-19T22:05', AHORA)).toBe('2026-11-20T03:05:00.000Z');
  });

  it('el minuto actual se envía como el instante actual exacto', function () {
    expect(instanteDeCampo('2026-11-20T10:45', AHORA)).toBe(AHORA.toISOString());
  });

  it.each(['', '2026-11-20', '2026-11-20 10:45', '2026-13-40T10:45'])(
    'un valor inválido (%s) no produce instante',
    function (valor) {
      expect(instanteDeCampo(valor, AHORA)).toBeNull();
      expect(errorFechaHecho(valor, '2026-11-18T00:00:00.000Z', AHORA)).toBe(
        MENSAJE_FECHA_OBLIGATORIA,
      );
    },
  );

  it.each([
    ['31 de noviembre', '2026-11-31T10:00'],
    ['31 de abril', '2026-04-31T10:00'],
    ['30 de febrero', '2026-02-30T10:00'],
    ['29 de febrero de un año no bisiesto', '2027-02-29T10:00'],
    ['29 de febrero de un año secular no bisiesto', '2100-02-29T10:00'],
    ['día cero', '2026-11-00T10:00'],
    ['mes cero', '2026-00-10T10:00'],
    ['las 24:00', '2026-11-20T24:00'],
    ['el minuto 60', '2026-11-20T10:60'],
  ])('rechaza una fecha imposible: %s, sin normalizarla a otra', function (_caso, valor) {
    expect(instanteDeCampo(valor, AHORA)).toBeNull();
    expect(errorFechaHecho(valor, '2026-01-01T00:00:00.000Z', AHORA)).toBe(
      MENSAJE_FECHA_OBLIGATORIA,
    );
  });

  it('acepta el 29 de febrero de un año bisiesto en la hora de Bogotá', function () {
    const ahora = new Date('2028-03-01T12:00:00.000Z');

    expect(instanteDeCampo('2028-02-29T10:00', ahora)).toBe('2028-02-29T15:00:00.000Z');
    expect(instanteDeCampo('2000-02-29T23:59', ahora)).toBe('2000-03-01T04:59:00.000Z');
    expect(errorFechaHecho('2028-02-29T10:00', '2028-02-28T00:00:00.000Z', ahora)).toBeNull();
  });

  it('acepta los bordes válidos de mes, día, hora y minuto', function () {
    expect(instanteDeCampo('2026-12-31T23:59', AHORA)).toBe('2027-01-01T04:59:00.000Z');
    expect(instanteDeCampo('2026-01-01T00:00', AHORA)).toBe('2026-01-01T05:00:00.000Z');
    expect(instanteDeCampo('2026-04-30T12:30', AHORA)).toBe('2026-04-30T17:30:00.000Z');
  });

  it('acepta desde la apertura hasta un minuto en el futuro', function () {
    expect(errorFechaHecho('2026-11-20T10:45', AHORA.toISOString(), AHORA)).toBeNull();
    expect(errorFechaHecho('2026-11-20T10:46', '2026-11-18T00:00:00.000Z', AHORA)).toBeNull();
    expect(errorFechaHecho('2026-11-20T10:47', '2026-11-18T00:00:00.000Z', AHORA)).toBe(
      MENSAJE_FECHA_FUTURA,
    );
    expect(errorFechaHecho('2026-11-17T18:59', '2026-11-18T00:00:00.000Z', AHORA)).toBe(
      MENSAJE_FECHA_ANTERIOR,
    );
  });
});
