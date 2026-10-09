import { formatearPesos } from './formato';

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
