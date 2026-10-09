import { calcularCambios } from './cambios';

describe('calcularCambios', function () {
  it('devuelve solo los campos que cambiaron, incluido null', function () {
    const base = { nombre: 'A', correo: 'a@b.co' as string | null, activo: true };

    expect(calcularCambios(base, { nombre: 'B', correo: null, activo: true })).toEqual({
      nombre: 'B',
      correo: null,
    });
    expect(calcularCambios(base, { ...base })).toEqual({});
  });
});
