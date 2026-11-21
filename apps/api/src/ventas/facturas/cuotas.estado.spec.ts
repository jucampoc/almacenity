import { Prisma } from '../../generated/prisma/client';
import {
  calcularEstadoDeCuotas,
  type CuotaPersistida,
  type EstadoDeCuotas,
  type MovimientosDeCuotas,
} from './cuotas';

const ANTES = new Date('2030-01-15T12:00:00.000Z');

function d(valor: string | number): Prisma.Decimal {
  return new Prisma.Decimal(valor);
}

function cuota(numero: number, monto: string | number, vencimiento: string): CuotaPersistida {
  return {
    numero,
    fecha: new Date(new Date(vencimiento).getTime() - 86399999),
    vencimiento: new Date(vencimiento),
    monto: d(monto),
  };
}

const TRES_CUOTAS = [
  cuota(1, 100, '2030-02-01T04:59:59.999Z'),
  cuota(2, 100, '2030-03-01T04:59:59.999Z'),
  cuota(3, 100, '2030-04-01T04:59:59.999Z'),
];

function movimientos(cambios: Partial<Record<keyof MovimientosDeCuotas, (string | number)[]>>) {
  return {
    pagosConfirmados: (cambios.pagosConfirmados ?? []).map(d),
    creditosAprobados: (cambios.creditosAprobados ?? []).map(d),
    transferenciasPendientes: (cambios.transferenciasPendientes ?? []).map(d),
  };
}

function resumen(resultado: EstadoDeCuotas) {
  return resultado.cuotas.map(function (estado) {
    return {
      numero: estado.numero,
      monto: estado.monto.toString(),
      pagado: estado.pagado.toString(),
      credito: estado.credito.toString(),
      enVerificacion: estado.enVerificacion.toString(),
      saldo: estado.saldo.toString(),
      porCobrar: estado.porCobrar.toString(),
      estado: estado.estado,
    };
  });
}

function fila(
  numero: number,
  monto: string,
  pagado: string,
  credito: string,
  enVerificacion: string,
  saldo: string,
  porCobrar: string,
  estado: string,
) {
  return { numero, monto, pagado, credito, enVerificacion, saldo, porCobrar, estado };
}

describe('calcularEstadoDeCuotas', function () {
  it('sin movimientos todas las cuotas quedan pendientes y la referencia es la primera', function () {
    const resultado = calcularEstadoDeCuotas(TRES_CUOTAS, movimientos({}), ANTES);

    expect(resumen(resultado)).toEqual([
      fila(1, '100', '0', '0', '0', '100', '100', 'pendiente'),
      fila(2, '100', '0', '0', '0', '100', '100', 'pendiente'),
      fila(3, '100', '0', '0', '0', '100', '100', 'pendiente'),
    ]);
    expect(resultado.referencia).toEqual({ numero: 1, porCobrar: d(100), saldo: d(100) });
  });

  it('distribuye los pagos de la cuota más antigua a la más nueva, sin importar el orden recibido', function () {
    const desordenadas = [TRES_CUOTAS[2], TRES_CUOTAS[0], TRES_CUOTAS[1]];

    const resultado = calcularEstadoDeCuotas(
      desordenadas,
      movimientos({ pagosConfirmados: [30, 20] }),
      ANTES,
    );

    expect(resumen(resultado)).toEqual([
      fila(1, '100', '50', '0', '0', '50', '50', 'parcial'),
      fila(2, '100', '0', '0', '0', '100', '100', 'pendiente'),
      fila(3, '100', '0', '0', '0', '100', '100', 'pendiente'),
    ]);
    expect(resultado.referencia).toEqual({ numero: 1, porCobrar: d(50), saldo: d(50) });
  });

  it('un pago que supera una cuota cubre las siguientes en orden', function () {
    const resultado = calcularEstadoDeCuotas(
      TRES_CUOTAS,
      movimientos({ pagosConfirmados: [250] }),
      ANTES,
    );

    expect(resumen(resultado)).toEqual([
      fila(1, '100', '100', '0', '0', '0', '0', 'pagada'),
      fila(2, '100', '100', '0', '0', '0', '0', 'pagada'),
      fila(3, '100', '50', '0', '0', '50', '50', 'parcial'),
    ]);
    expect(resultado.referencia).toEqual({ numero: 3, porCobrar: d(50), saldo: d(50) });
    expect(resultado.sobrante.pagado).toEqual(d(0));
  });

  it('varios pagos parciales se acumulan en la misma cuota antes de pasar a la siguiente', function () {
    const resultado = calcularEstadoDeCuotas(
      TRES_CUOTAS,
      movimientos({ pagosConfirmados: [40, 40, 40] }),
      ANTES,
    );

    expect(resumen(resultado)).toEqual([
      fila(1, '100', '100', '0', '0', '0', '0', 'pagada'),
      fila(2, '100', '20', '0', '0', '80', '80', 'parcial'),
      fila(3, '100', '0', '0', '0', '100', '100', 'pendiente'),
    ]);
  });

  it('los créditos se aplican en orden después de los pagos y se informan aparte del pago', function () {
    const resultado = calcularEstadoDeCuotas(
      TRES_CUOTAS,
      movimientos({ pagosConfirmados: [60], creditosAprobados: [30, 50] }),
      ANTES,
    );

    expect(resumen(resultado)).toEqual([
      fila(1, '100', '60', '40', '0', '0', '0', 'cubierta'),
      fila(2, '100', '0', '40', '0', '60', '60', 'parcial'),
      fila(3, '100', '0', '0', '0', '100', '100', 'pendiente'),
    ]);
  });

  it.each([
    ['totalmente por crédito', [], [100], fila(1, '100', '0', '100', '0', '0', '0', 'cubierta')],
    [
      'en parte por pago y en parte por crédito hasta cero',
      [70],
      [30],
      fila(1, '100', '70', '30', '0', '0', '0', 'cubierta'),
    ],
    ['solo en parte por crédito', [], [40], fila(1, '100', '0', '40', '0', '60', '60', 'parcial')],
  ] as const)(
    'una cuota cubierta %s no se llama pagada y conserva separados el pago y el crédito',
    function (_caso, pagos, creditos, esperada) {
      const resultado = calcularEstadoDeCuotas(
        TRES_CUOTAS,
        movimientos({ pagosConfirmados: [...pagos], creditosAprobados: [...creditos] }),
        ANTES,
      );

      expect(resumen(resultado)[0]).toEqual(esperada);
    },
  );

  it('una cuota que llega a cero solo con pagos confirmados queda pagada', function () {
    const resultado = calcularEstadoDeCuotas(
      TRES_CUOTAS,
      movimientos({ pagosConfirmados: [60, 40] }),
      ANTES,
    );

    expect(resumen(resultado)[0]).toEqual(fila(1, '100', '100', '0', '0', '0', '0', 'pagada'));
  });

  it('las transferencias pendientes se reservan después de pagos y créditos, sin reducir el saldo real', function () {
    const resultado = calcularEstadoDeCuotas(
      TRES_CUOTAS,
      movimientos({
        pagosConfirmados: [70],
        creditosAprobados: [10],
        transferenciasPendientes: [20, 70],
      }),
      ANTES,
    );

    expect(resumen(resultado)).toEqual([
      fila(1, '100', '70', '10', '20', '20', '0', 'en_verificacion'),
      fila(2, '100', '0', '0', '70', '100', '30', 'parcial'),
      fila(3, '100', '0', '0', '0', '100', '100', 'pendiente'),
    ]);
    expect(resultado.referencia).toEqual({ numero: 2, porCobrar: d(30), saldo: d(100) });
  });

  it('una transferencia pendiente sola deja la cuota parcial si no la cubre y en verificación si la cubre', function () {
    const parcial = calcularEstadoDeCuotas(
      TRES_CUOTAS,
      movimientos({ transferenciasPendientes: [40] }),
      ANTES,
    );
    const cubierta = calcularEstadoDeCuotas(
      TRES_CUOTAS,
      movimientos({ transferenciasPendientes: [100] }),
      ANTES,
    );

    expect(resumen(parcial)[0]).toEqual(fila(1, '100', '0', '0', '40', '100', '60', 'parcial'));
    expect(resumen(cubierta)[0]).toEqual(
      fila(1, '100', '0', '0', '100', '100', '0', 'en_verificacion'),
    );
    expect(cubierta.referencia).toEqual({ numero: 2, porCobrar: d(100), saldo: d(100) });
  });

  it('con todo pagado o cubierto no hay referencia y el excedente de cada movimiento queda como sobrante', function () {
    const resultado = calcularEstadoDeCuotas(
      TRES_CUOTAS,
      movimientos({
        pagosConfirmados: [280],
        creditosAprobados: [30],
        transferenciasPendientes: [15],
      }),
      ANTES,
    );

    expect(
      resultado.cuotas.map(function (estado) {
        return estado.estado;
      }),
    ).toEqual(['pagada', 'pagada', 'cubierta']);
    expect(resumen(resultado)[2]).toEqual(fila(3, '100', '80', '20', '0', '0', '0', 'cubierta'));
    expect(resultado.referencia).toBeNull();
    expect(resultado.sobrante).toEqual({
      pagado: d(0),
      credito: d(10),
      enVerificacion: d(15),
    });
  });

  it('la referencia salta las cuotas cubiertas por transferencias y devuelve por cobrar y saldo real', function () {
    const resultado = calcularEstadoDeCuotas(
      TRES_CUOTAS,
      movimientos({ pagosConfirmados: [100], transferenciasPendientes: [100, 25] }),
      ANTES,
    );

    expect(resultado.referencia).toEqual({ numero: 3, porCobrar: d(75), saldo: d(100) });
  });

  describe('vencimiento según el instante del servidor', function () {
    const VENCE = new Date('2030-02-01T04:59:59.999Z');

    it.each([
      ['un milisegundo antes del último instante', new Date(VENCE.getTime() - 1), false],
      ['en el último instante del día en Bogotá', VENCE, false],
      ['un milisegundo después', new Date(VENCE.getTime() + 1), true],
    ])('%s, con importe por cobrar, la cuota vencida es %s', function (_caso, instante, vencida) {
      const resultado = calcularEstadoDeCuotas(TRES_CUOTAS, movimientos({}), instante);

      expect(resultado.cuotas[0].vencida).toBe(vencida);
      expect(resultado.cuotas[0].estado).toBe(vencida ? 'vencida' : 'pendiente');
      expect(resultado.cuotas[1].vencida).toBe(false);
    });

    const DESPUES = new Date('2030-02-01T05:00:00.000Z');

    it('una cuota con abono, crédito y una reserva parcial sigue vencida por el resto sin reservar', function () {
      const resultado = calcularEstadoDeCuotas(
        TRES_CUOTAS,
        movimientos({
          pagosConfirmados: [50],
          creditosAprobados: [10],
          transferenciasPendientes: [25],
        }),
        DESPUES,
      );

      expect(resumen(resultado)[0]).toEqual(
        fila(1, '100', '50', '10', '25', '40', '15', 'vencida'),
      );
      expect(resultado.cuotas[0].vencida).toBe(true);
      expect(resultado.referencia).toEqual({ numero: 1, porCobrar: d(15), saldo: d(40) });
    });

    it.each([
      ['antes del vencimiento', ANTES],
      ['después del vencimiento', DESPUES],
    ])(
      'una transferencia que reserva todo lo que falta deja la cuota en verificación %s, sin marcarla vencida',
      function (_caso, instante) {
        const resultado = calcularEstadoDeCuotas(
          TRES_CUOTAS,
          movimientos({ pagosConfirmados: [30], transferenciasPendientes: [70] }),
          instante,
        );

        expect(resumen(resultado)[0]).toEqual(
          fila(1, '100', '30', '0', '70', '70', '0', 'en_verificacion'),
        );
        expect(resultado.cuotas[0].vencida).toBe(false);
        expect(resultado.referencia?.numero).toBe(2);
      },
    );

    it('una cuota pagada después de su vencimiento queda pagada y sin marca de vencida', function () {
      const resultado = calcularEstadoDeCuotas(
        TRES_CUOTAS,
        movimientos({ pagosConfirmados: [100] }),
        new Date('2031-01-01T00:00:00.000Z'),
      );

      expect(resultado.cuotas[0]).toMatchObject({ estado: 'pagada', vencida: false });
      expect(resultado.cuotas[1]).toMatchObject({ estado: 'vencida', vencida: true });
    });

    it('una cuota cubierta por crédito después de su vencimiento no figura vencida', function () {
      const resultado = calcularEstadoDeCuotas(
        TRES_CUOTAS,
        movimientos({ creditosAprobados: [100] }),
        DESPUES,
      );

      expect(resultado.cuotas[0]).toMatchObject({ estado: 'cubierta', vencida: false });
    });
  });

  describe('precisión de centavos', function () {
    const CON_RESIDUO = [
      cuota(1, '33333.33', '2030-02-01T04:59:59.999Z'),
      cuota(2, '33333.33', '2030-03-01T04:59:59.999Z'),
      cuota(3, '33333.34', '2030-04-01T04:59:59.999Z'),
    ];

    it('suma 0,1 + 0,2 como 0,3 exacto y descuenta centavos sin redondeos', function () {
      const resultado = calcularEstadoDeCuotas(
        CON_RESIDUO,
        movimientos({
          pagosConfirmados: ['0.1', '0.2'],
          creditosAprobados: ['0.01'],
          transferenciasPendientes: ['33333.01'],
        }),
        ANTES,
      );

      expect(resumen(resultado)[0]).toEqual(
        fila(1, '33333.33', '0.3', '0.01', '33333.01', '33333.02', '0.01', 'parcial'),
      );
      expect(resultado.referencia).toEqual({
        numero: 1,
        porCobrar: d('0.01'),
        saldo: d('33333.02'),
      });
    });

    it('un pago por el total exacto deja todas las cuotas en cero, incluida la del residuo', function () {
      const resultado = calcularEstadoDeCuotas(
        CON_RESIDUO,
        movimientos({ pagosConfirmados: ['66666.66', '33333.34'] }),
        ANTES,
      );

      expect(
        resultado.cuotas.map(function (estado) {
          return [estado.pagado.toString(), estado.saldo.toString()];
        }),
      ).toEqual([
        ['33333.33', '0'],
        ['33333.33', '0'],
        ['33333.34', '0'],
      ]);
      expect(resultado.sobrante.pagado).toEqual(d(0));
    });

    it('un centavo menos que el total deja ese centavo en la última cuota', function () {
      const resultado = calcularEstadoDeCuotas(
        CON_RESIDUO,
        movimientos({ pagosConfirmados: ['99999.99'] }),
        ANTES,
      );

      expect(resumen(resultado)[2]).toEqual(
        fila(3, '33333.34', '33333.33', '0', '0', '0.01', '0.01', 'parcial'),
      );
      expect(resultado.referencia).toEqual({ numero: 3, porCobrar: d('0.01'), saldo: d('0.01') });
    });
  });

  it('usa los montos y fechas recibidos sin recalcularlos ni modificar la entrada', function () {
    const entrada = [
      cuota(2, '10.5', '2030-03-01T04:59:59.999Z'),
      cuota(1, '7', '2030-02-01T04:59:59.999Z'),
    ];
    const copia = entrada.map(function (fila) {
      return { ...fila };
    });

    const resultado = calcularEstadoDeCuotas(
      entrada,
      movimientos({ pagosConfirmados: [8] }),
      ANTES,
    );

    expect(entrada).toEqual(copia);
    expect(resultado.cuotas[0]).toMatchObject({
      numero: 1,
      fecha: copia[1].fecha,
      vencimiento: copia[1].vencimiento,
      monto: d(7),
      pagado: d(7),
    });
    expect(resultado.cuotas[1]).toMatchObject({ numero: 2, monto: d('10.5'), pagado: d(1) });
  });

  it('sin cuotas no hay referencia y todo el movimiento queda como sobrante', function () {
    const resultado = calcularEstadoDeCuotas(
      [],
      movimientos({ pagosConfirmados: [5], transferenciasPendientes: [3] }),
      ANTES,
    );

    expect(resultado).toEqual({
      cuotas: [],
      referencia: null,
      sobrante: { pagado: d(5), credito: d(0), enVerificacion: d(3) },
    });
  });
});
