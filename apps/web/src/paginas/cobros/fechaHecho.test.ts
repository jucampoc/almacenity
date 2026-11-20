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
