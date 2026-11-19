import { calcularPrecioFinal, descuentoEfectivo, tieneDescuento } from '@almacenity/tipos';
import { Prisma } from '../generated/prisma/client';
import { calcularPrecioFinalVigente } from './inventario.service';

const AHORA = new Date('2026-11-20T15:00:00.000Z');

function precio(valor: string, vigenteDesde: string) {
  return { precio: new Prisma.Decimal(valor), vigenteDesde: new Date(vigenteDesde) };
}

describe('precio final con descuento', function () {
  it.each([
    ['sin descuento (null)', 9900, null, 9900],
    ['sin descuento (undefined)', 9900, undefined, 9900],
    ['0 %', 9900, 0, 9900],
    ['100 %', 9900, 100, 0],
    ['15 %', 9900, 15, 8415],
    ['12,5 %', 9900, 12.5, 8662.5],
    ['33,33 % redondea a dos decimales', 9999.99, 33.33, 6666.99],
    ['10 % sobre centavos', 0.05, 10, 0.05],
    ['50 % redondea la mitad hacia arriba', 0.05, 50, 0.03],
    ['1 % sobre un precio con decimales', 1234.56, 1, 1222.21],
    ['99,99 %', 10000, 99.99, 1],
  ])('%s', function (_caso, normal, porcentaje, esperado) {
    expect(calcularPrecioFinal(normal, porcentaje)).toBe(esperado);
  });

  it('es exacto con el precio máximo de la columna DECIMAL(12,2)', function () {
    expect(calcularPrecioFinal(9999999999.99, 0.01)).toBe(9998999999.99);
    expect(calcularPrecioFinal(9999999999.99, 33.33)).toBe(6666999999.99);
  });

  it('el mismo resultado sale de valores Decimal convertidos', function () {
    const normal = Number(new Prisma.Decimal('8000.10'));
    const porcentaje = Number(new Prisma.Decimal('7.25'));

    expect(calcularPrecioFinal(normal, porcentaje)).toBe(7420.09);
  });

  it('0 y null no son descuento; el efectivo se informa con dos decimales', function () {
    expect(tieneDescuento(0)).toBe(false);
    expect(tieneDescuento(null)).toBe(false);
    expect(tieneDescuento(0.01)).toBe(true);
    expect(descuentoEfectivo(0)).toBeNull();
    expect(descuentoEfectivo(null)).toBeNull();
    expect(descuentoEfectivo(12.5)).toBe(12.5);
  });

  describe('sobre el precio vigente', function () {
    const precios = [
      precio('9000', '2026-10-01T05:00:00.000Z'),
      precio('10000', '2026-11-20T05:00:00.000Z'),
      precio('12000', '2026-12-01T05:00:00.000Z'),
    ];

    it('aplica el descuento al precio normal vigente, no al programado', function () {
      expect(calcularPrecioFinalVigente(precios, new Prisma.Decimal('20'), AHORA)).toBe(8000);
    });

    it('cuando el precio programado entra en vigor, el descuento se aplica a él', function () {
      const despues = new Date('2026-12-01T05:00:00.000Z');

      expect(calcularPrecioFinalVigente(precios, new Prisma.Decimal('20'), despues)).toBe(9600);
    });

    it('sin precio vigente no hay precio final', function () {
      expect(
        calcularPrecioFinalVigente([precio('5000', '2027-01-01T05:00:00.000Z')], null, AHORA),
      ).toBeNull();
    });
  });
});
