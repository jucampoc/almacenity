import { formatearMontoEditable, interpretarMonto } from './montos';

describe('interpretarMonto', function () {
  it.each([
    ['22000', 22000],
    ['22.000', 22000],
    ['22.000,5', 22000.5],
    ['12500,50', 12500.5],
    ['1.500.000', 1500000],
    ['0', 0],
    ['8.000,25', 8000.25],
    ['  9.900  ', 9900],
  ])('interpreta "%s" como %d', function (texto: string, esperado: number) {
    expect(interpretarMonto(texto)).toBe(esperado);
  });

  it.each([
    [''],
    ['   '],
    ['abc'],
    ['12a'],
    ['12,345'],
    ['-500'],
    ['22.00'],
    ['1.5'],
    ['22,'],
    ['1.0000'],
  ])('rechaza "%s"', function (texto: string) {
    expect(interpretarMonto(texto)).toBeNull();
  });
});

describe('formatearMontoEditable', function () {
  it.each([
    [22000, '22.000'],
    [12500.5, '12.500,5'],
    [8000.25, '8.000,25'],
    [0, '0'],
  ])(
    'muestra %d como "%s" y se puede volver a interpretar',
    function (valor: number, texto: string) {
      expect(formatearMontoEditable(valor)).toBe(texto);
      expect(interpretarMonto(formatearMontoEditable(valor))).toBe(valor);
    },
  );
});
