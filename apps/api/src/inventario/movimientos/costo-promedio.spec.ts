import { Prisma } from '../../generated/prisma/client';
import { calcularCostoPromedio } from './costo-promedio';

function decimal(valor: string): Prisma.Decimal {
  return new Prisma.Decimal(valor);
}

describe('calcularCostoPromedio', function () {
  it('con stock 0 toma el costo de la entrada', function () {
    expect(calcularCostoPromedio(0, decimal('9999'), 5, decimal('1234.56')).toString()).toBe(
      '1234.56',
    );
  });

  it('calcula un promedio exacto', function () {
    expect(calcularCostoPromedio(40, decimal('6500'), 10, decimal('7000')).toString()).toBe('6600');
  });

  it('redondea a 2 decimales con mitad hacia arriba', function () {
    expect(calcularCostoPromedio(15, decimal('28000'), 5, decimal('30000.55')).toString()).toBe(
      '28500.14',
    );
    expect(calcularCostoPromedio(1, decimal('0.01'), 1, decimal('0.02')).toString()).toBe('0.02');
    expect(calcularCostoPromedio(3, decimal('10'), 1, decimal('10.01')).toString()).toBe('10');
  });

  it('no pierde precisión con valores grandes', function () {
    const resultado = calcularCostoPromedio(
      9_999_999,
      decimal('9999999999.99'),
      1,
      decimal('0.01'),
    );

    expect(resultado.toString()).toBe('9999998999.99');
  });

  it('evita el error de coma flotante de number', function () {
    expect(0.1 * 3 + 0.2 * 3).not.toBe(0.9);
    expect(calcularCostoPromedio(3, decimal('0.1'), 3, decimal('0.2')).toString()).toBe('0.15');
  });
});
