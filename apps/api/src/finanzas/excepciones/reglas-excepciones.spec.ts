import {
  accionesDisponibles,
  custodiaInicial,
  estadoDelPago,
  type DatosParaAcciones,
} from './reglas-excepciones';

describe('custodiaInicial', function () {
  const base = { recibidoPorId: 4, cuadreRecibidoPorId: null };

  it.each([
    [
      'transferencia pendiente',
      { medio: 'transferencia', confirmado: false, cuadreId: null },
      { custodia: 'sin_verificar', custodioId: null, incoherente: false },
    ],
    [
      'transferencia confirmada',
      { medio: 'transferencia', confirmado: true, cuadreId: null },
      { custodia: 'banco', custodioId: null, incoherente: false },
    ],
    [
      'efectivo sin cuadre',
      { medio: 'efectivo', confirmado: false, cuadreId: null },
      { custodia: 'persona', custodioId: 4, incoherente: false },
    ],
    [
      'efectivo confirmado al registrarlo, sin cuadre',
      { medio: 'efectivo', confirmado: true, cuadreId: null },
      { custodia: 'persona', custodioId: 4, incoherente: false },
    ],
  ] as const)('%s', function (_caso, pago, esperado) {
    expect(custodiaInicial({ ...base, ...pago })).toEqual(esperado);
  });

  it('el efectivo cuadrado queda con quien recibió el cuadre, no con quien recibió el pago', function () {
    expect(
      custodiaInicial({
        medio: 'efectivo',
        confirmado: true,
        cuadreId: 9,
        recibidoPorId: 4,
        cuadreRecibidoPorId: 2,
      }),
    ).toEqual({ custodia: 'persona', custodioId: 2, incoherente: false });
  });

  it.each([
    ['efectivo con cuadre sin confirmar', { medio: 'efectivo', confirmado: false, cuadreId: 9 }],
    ['transferencia con cuadre', { medio: 'transferencia', confirmado: true, cuadreId: 9 }],
  ] as const)('%s es incoherente y queda sin verificar', function (_caso, pago) {
    expect(custodiaInicial({ ...base, cuadreRecibidoPorId: 2, ...pago })).toEqual({
      custodia: 'sin_verificar',
      custodioId: null,
      incoherente: true,
    });
  });
});

describe('estadoDelPago', function () {
  it.each([
    [{ confirmado: false, cuadreId: null }, 'pendiente'],
    [{ confirmado: true, cuadreId: null }, 'confirmado'],
    [{ confirmado: true, cuadreId: 3 }, 'cuadrado'],
  ] as const)('%o es %s', function (pago, estado) {
    expect(estadoDelPago(pago)).toBe(estado);
  });
});

describe('accionesDisponibles', function () {
  function datos(cambios: Partial<DatosParaAcciones> = {}): DatosParaAcciones {
    return {
      estado: 'abierta',
      custodia: 'persona',
      custodioId: 4,
      cantidadEventos: 1,
      pago: { medio: 'efectivo', confirmado: false, cuadreId: null, recibidoPorId: 4 },
      ...cambios,
    };
  }

  it('una excepción cerrada no admite acciones', function () {
    expect(accionesDisponibles(datos({ estado: 'cerrada' }))).toEqual([]);
  });

  it('una transferencia pendiente sin verificar admite verificar o marcar no recibida', function () {
    expect(
      accionesDisponibles(
        datos({
          custodia: 'sin_verificar',
          custodioId: null,
          pago: { medio: 'transferencia', confirmado: false, cuadreId: null, recibidoPorId: 4 },
        }),
      ),
    ).toEqual(['verificar_recepcion', 'marcar_no_recibida']);
  });

  it('una transferencia confirmada pero incoherente solo admite verificar', function () {
    expect(
      accionesDisponibles(
        datos({
          custodia: 'sin_verificar',
          custodioId: null,
          pago: { medio: 'transferencia', confirmado: true, cuadreId: 3, recibidoPorId: 4 },
        }),
      ),
    ).toEqual(['verificar_recepcion']);
  });

  it('el efectivo sin verificar admite verificar o registrado por error', function () {
    expect(
      accionesDisponibles(
        datos({
          custodia: 'sin_verificar',
          custodioId: null,
          pago: { medio: 'efectivo', confirmado: true, cuadreId: null, recibidoPorId: 4 },
        }),
      ),
    ).toEqual(['verificar_recepcion', 'registrado_por_error']);
  });

  it('el dinero en el banco solo se devuelve', function () {
    expect(
      accionesDisponibles(
        datos({
          custodia: 'banco',
          custodioId: null,
          pago: { medio: 'transferencia', confirmado: true, cuadreId: null, recibidoPorId: 4 },
        }),
      ),
    ).toEqual(['devolver_al_cliente']);
  });

  it.each([
    ['sin confirmar', false],
    ['confirmado al registrarlo', true],
  ])(
    'el efectivo recién recibido %s admite entregar, devolver o registrado por error',
    function (_caso, confirmado) {
      expect(
        accionesDisponibles(
          datos({ pago: { medio: 'efectivo', confirmado, cuadreId: null, recibidoPorId: 4 } }),
        ),
      ).toEqual(['registrado_por_error', 'entregar_a_bodega', 'devolver_al_cliente']);
    },
  );

  it.each([
    ['después de otro evento', { cantidadEventos: 2 }],
    ['en manos de otra persona', { custodioId: 2 }],
    [
      'cuadrado',
      { pago: { medio: 'efectivo', confirmado: true, cuadreId: 3, recibidoPorId: 4 } as const },
    ],
  ])('el efectivo %s ya no admite registrado por error', function (_caso, cambios) {
    expect(accionesDisponibles(datos(cambios))).toEqual([
      'entregar_a_bodega',
      'devolver_al_cliente',
    ]);
  });
});
