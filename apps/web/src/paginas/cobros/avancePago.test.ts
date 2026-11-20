import { anchoBarraPagada, formatearPorcentajePagado, porcentajePagado } from './avancePago';

describe('avance del pago', function () {
  it.each([
    [0, 100000, 0],
    [25000, 100000, 25],
    [100000, 100000, 100],
    [5000, 0, 0],
    [0, 0, 0],
  ])('%s abonado de %s es %s %%', function (abonado, total, esperado) {
    expect(porcentajePagado(abonado, total)).toBe(esperado);
  });

  it.each([
    [-5, 0],
    [0, 0],
    [42.5, 42.5],
    [100, 100],
    [130, 100],
  ])('la barra de %s %% mide %s %%', function (porcentaje, ancho) {
    expect(anchoBarraPagada(porcentaje)).toBe(ancho);
  });

  it.each([
    [0, '0 %'],
    [100 / 3, '33,3 %'],
    [99.96, '99,9 %'],
    [100, '100 %'],
    [130, '130 %'],
  ])('%s se muestra como "%s", sin redondear hacia arriba', function (porcentaje, texto) {
    expect(formatearPorcentajePagado(porcentaje)).toBe(texto);
  });
});
