import {
  formatearPorcentaje,
  formatearPorcentajeEditable,
  interpretarPorcentaje,
} from './porcentajes';

describe('porcentajes', function () {
  it.each([
    ['', null],
    ['  ', null],
    ['0', 0],
    ['15', 15],
    ['12,5', 12.5],
    ['12.5', 12.5],
    ['33,33', 33.33],
    ['100', 100],
    ['100,00', 100],
  ])('interpreta %j como %p', function (texto, valor) {
    expect(interpretarPorcentaje(texto)).toEqual({ valido: true, valor });
  });

  it.each(['100,01', '101', '-1', '12,345', '1.000', 'abc', '15%'])('rechaza %j', function (texto) {
    expect(interpretarPorcentaje(texto)).toEqual({ valido: false });
  });

  it('formatea para editar y para mostrar', function () {
    expect(formatearPorcentajeEditable(null)).toBe('');
    expect(formatearPorcentajeEditable(12.5)).toBe('12,5');
    expect(formatearPorcentajeEditable(0)).toBe('0');
    expect(formatearPorcentaje(33.33)).toBe('33,33 %');
  });
});
