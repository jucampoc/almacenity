import { enmascararCorreo, situacionDe } from './reglas-correos-recuperacion';

const AHORA = new Date('2026-12-17T15:00:00.000Z');

describe('reglas de los correos de recuperación (D245)', function () {
  it('enmascara la dirección dejando solo la primera letra y el dominio', function () {
    expect(enmascararCorreo('respaldo@correo.test')).toBe('r***@correo.test');
    expect(enmascararCorreo('a@correo.test')).toBe('a***@correo.test');
    expect(enmascararCorreo('"a@b"@correo.test')).toBe('"***@correo.test');
  });

  it('la dirección sirve desde el instante en que termina la espera', function () {
    expect(
      situacionDe({ disponibleDesde: new Date(AHORA.getTime() + 1), vigenteHasta: null }, AHORA),
    ).toBe('en_espera');
    expect(situacionDe({ disponibleDesde: AHORA, vigenteHasta: null }, AHORA)).toBe('disponible');
    expect(situacionDe({ disponibleDesde: AHORA, vigenteHasta: AHORA }, AHORA)).toBe('saliente');
  });
});
