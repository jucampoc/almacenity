import { formatearFecha, formatearPesos } from './formato';

function normalizarEspacios(texto: string): string {
  return texto.replace(/\s/g, ' ');
}

describe('formatearPesos', function () {
  it.each([
    [22000, '$ 22.000'],
    [0, '$ 0'],
    [1500000, '$ 1.500.000'],
    [12500.5, '$ 12.500,5'],
    [8000.25, '$ 8.000,25'],
  ])('formatea %d como %s', function (valor: number, esperado: string) {
    expect(normalizarEspacios(formatearPesos(valor))).toBe(esperado);
  });
});

describe('formatearFecha', function () {
  it('formatea una fecha ISO en es-CO', function () {
    expect(normalizarEspacios(formatearFecha('2026-10-06T17:00:00.000Z'))).toBe('6/10/2026');
  });
});
