import { Prisma } from '../../generated/prisma/client';
import {
  calcularCuotas,
  fechaInicioDeCuotas,
  fechasDeCuotas,
  MENSAJES_CUOTAS,
  montosDeCuotas,
  type PlanCuotas,
} from './cuotas';

function plan(cambios: Partial<PlanCuotas>): PlanCuotas {
  return { periodicidad: 'mensual', numeroCuotas: 1, fechaInicio: '2026-11-20', ...cambios };
}

function textos(montos: Prisma.Decimal[]): string[] {
  return montos.map(function (monto) {
    return monto.toFixed(2);
  });
}

function suma(montos: Prisma.Decimal[]): string {
  return montos
    .reduce(function (acumulado, monto) {
      return acumulado.plus(monto);
    }, new Prisma.Decimal(0))
    .toFixed(2);
}

describe('fechas de las cuotas', function () {
  it('quincenal avanza 15 días calendario desde la cuota anterior, cruzando el año', function () {
    expect(
      fechasDeCuotas(
        plan({ periodicidad: 'quincenal', numeroCuotas: 4, fechaInicio: '2026-11-20' }),
      ),
    ).toEqual(['2026-11-20', '2026-12-05', '2026-12-20', '2027-01-04']);
  });

  it.each([
    ['bisiesto', '2028-02-20', '2028-03-06'],
    ['no bisiesto', '2026-02-20', '2026-03-07'],
  ])('quincenal cruza febrero %s sin saltar ni repetir días', function (_caso, inicio, segunda) {
    expect(
      fechasDeCuotas(plan({ periodicidad: 'quincenal', numeroCuotas: 2, fechaInicio: inicio })),
    ).toEqual([inicio, segunda]);
  });

  it('mensual conserva el día del mes y cambia de año', function () {
    expect(fechasDeCuotas(plan({ numeroCuotas: 3, fechaInicio: '2026-11-15' }))).toEqual([
      '2026-11-15',
      '2026-12-15',
      '2027-01-15',
    ]);
  });

  it('mensual el día 31 usa el último día de los meses cortos y vuelve al 31 en los largos', function () {
    expect(fechasDeCuotas(plan({ numeroCuotas: 8, fechaInicio: '2026-01-31' }))).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
      '2026-04-30',
      '2026-05-31',
      '2026-06-30',
      '2026-07-31',
      '2026-08-31',
    ]);
  });

  it.each([
    ['31 de enero en año bisiesto', '2028-01-31', '2028-02-29'],
    ['29 de enero en año bisiesto', '2028-01-29', '2028-02-29'],
    ['29 de enero en año no bisiesto', '2026-01-29', '2026-02-28'],
    ['30 de enero en año secular no bisiesto', '2100-01-30', '2100-02-28'],
    ['31 de enero en año secular bisiesto', '2000-01-31', '2000-02-29'],
  ])('mensual en febrero: %s', function (_caso, inicio, febrero) {
    expect(fechasDeCuotas(plan({ numeroCuotas: 2, fechaInicio: inicio }))).toEqual([
      inicio,
      febrero,
    ]);
  });

  it('mensual desde el 29 de febrero bisiesto mantiene el 29', function () {
    expect(fechasDeCuotas(plan({ numeroCuotas: 3, fechaInicio: '2028-02-29' }))).toEqual([
      '2028-02-29',
      '2028-03-29',
      '2028-04-29',
    ]);
  });

  it('mensual desde diciembre cruza el año sin perder el día', function () {
    expect(fechasDeCuotas(plan({ numeroCuotas: 3, fechaInicio: '2026-12-31' }))).toEqual([
      '2026-12-31',
      '2027-01-31',
      '2027-02-28',
    ]);
  });

  it('el vencimiento de cada cuota es el final de ese día en Bogotá', function () {
    const cuotas = calcularCuotas(
      plan({ periodicidad: 'quincenal', numeroCuotas: 2, fechaInicio: '2026-12-31' }),
      new Prisma.Decimal(100),
    );

    expect(
      cuotas.map(function (cuota) {
        return [cuota.fecha, cuota.vencimiento.toISOString()];
      }),
    ).toEqual([
      ['2026-12-31', '2027-01-01T04:59:59.999Z'],
      ['2027-01-15', '2027-01-16T04:59:59.999Z'],
    ]);
  });

  it('la fecha de inicio guardada como instante se lee en la hora de Bogotá', function () {
    expect(fechaInicioDeCuotas(new Date('2026-11-21T03:00:00.000Z'))).toBe('2026-11-20');
    expect(fechaInicioDeCuotas(new Date('2026-11-21T05:00:00.000Z'))).toBe('2026-11-21');
  });
});

describe('montos de las cuotas', function () {
  it.each([
    ['100.000 en 3', '100000', 3, ['33333.33', '33333.33', '33333.34']],
    ['61.800,50 en 4', '61800.50', 4, ['15450.12', '15450.12', '15450.12', '15450.14']],
    ['5 centavos en 3', '0.05', 3, ['0.01', '0.01', '0.03']],
    ['una sola cuota', '1234.56', 1, ['1234.56']],
    ['un total exacto', '90000', 3, ['30000.00', '30000.00', '30000.00']],
    ['total cero', '0', 2, ['0.00', '0.00']],
  ])(
    'reparte %s en centavos y ajusta el residuo en la última',
    function (_caso, total, cuotas, esperados) {
      const montos = montosDeCuotas(new Prisma.Decimal(total), cuotas);

      expect(textos(montos)).toEqual(esperados);
      expect(suma(montos)).toBe(new Prisma.Decimal(total).toFixed(2));
      expect(
        montos.every(function (monto) {
          return monto.decimalPlaces() <= 2;
        }),
      ).toBe(true);
    },
  );

  it('calcula fechas y montos juntos con su número de cuota', function () {
    const cuotas = calcularCuotas(
      plan({ periodicidad: 'mensual', numeroCuotas: 3, fechaInicio: '2026-01-31' }),
      new Prisma.Decimal('100000'),
    );

    expect(
      cuotas.map(function (cuota) {
        return [cuota.numero, cuota.fecha, cuota.monto.toFixed(2)];
      }),
    ).toEqual([
      [1, '2026-01-31', '33333.33'],
      [2, '2026-02-28', '33333.33'],
      [3, '2026-03-31', '33333.34'],
    ]);
  });
});

describe('validación de entradas', function () {
  it.each([0, -1, 1.5, 121, Number.NaN, Number.POSITIVE_INFINITY])(
    'rechaza %p cuotas',
    function (numeroCuotas) {
      expect(function () {
        fechasDeCuotas(plan({ numeroCuotas }));
      }).toThrow(MENSAJES_CUOTAS.numeroCuotas);
      expect(function () {
        montosDeCuotas(new Prisma.Decimal(100), numeroCuotas);
      }).toThrow(MENSAJES_CUOTAS.numeroCuotas);
    },
  );

  it.each([
    '2026-02-30',
    '2027-02-29',
    '2026-13-01',
    '2026-00-10',
    '2026-04-31',
    '2026-1-05',
    '20261105',
    '',
    '2026-11-20T00:00',
  ])('rechaza la fecha de inicio %p sin normalizarla', function (fechaInicio) {
    expect(function () {
      fechasDeCuotas(plan({ fechaInicio }));
    }).toThrow(MENSAJES_CUOTAS.fechaInicio);
  });

  it('acepta hasta 120 cuotas', function () {
    expect(fechasDeCuotas(plan({ numeroCuotas: 120, fechaInicio: '2026-01-31' })).at(-1)).toBe(
      '2035-12-31',
    );
    expect(suma(montosDeCuotas(new Prisma.Decimal('1000'), 120))).toBe('1000.00');
  });

  it('rechaza una periodicidad desconocida', function () {
    expect(function () {
      fechasDeCuotas({ ...plan({}), periodicidad: 'semanal' as PlanCuotas['periodicidad'] });
    }).toThrow(MENSAJES_CUOTAS.periodicidad);
  });

  it.each(['-0.01', '10.001', 'NaN', 'Infinity'])('rechaza el total %p', function (total) {
    expect(function () {
      montosDeCuotas(new Prisma.Decimal(total), 2);
    }).toThrow(MENSAJES_CUOTAS.total);
  });

  it('rechaza un instante inválido como fecha de inicio', function () {
    expect(function () {
      fechaInicioDeCuotas(new Date('no es fecha'));
    }).toThrow(MENSAJES_CUOTAS.instante);
  });

  it('no consulta la hora actual', function () {
    const ahora = jest.spyOn(Date, 'now').mockImplementation(function () {
      throw new Error('no debe leer la hora actual');
    });
    try {
      expect(
        calcularCuotas(
          plan({ periodicidad: 'quincenal', numeroCuotas: 3 }),
          new Prisma.Decimal('100'),
        ),
      ).toHaveLength(3);
    } finally {
      ahora.mockRestore();
    }
  });
});
