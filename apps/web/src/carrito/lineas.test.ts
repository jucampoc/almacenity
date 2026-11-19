import type { VarianteCarrito } from '@almacenity/tipos';
import {
  agregarLinea,
  aplicarRevalidacion,
  calcularTotales,
  cambiarCantidadLinea,
  describirCambio,
  MAXIMO_LINEAS_CARRITO,
  quitarLinea,
  type DatosLineaCarrito,
  type LineaCarrito,
} from './lineas';

function datos(varianteId: number, cambios: Partial<DatosLineaCarrito> = {}): DatosLineaCarrito {
  return {
    varianteId,
    productoId: varianteId,
    codigo: `P-${varianteId}`,
    nombre: `Producto ${varianteId}`,
    variante: null,
    codigoVariante: null,
    precio: 1000,
    disponible: 5,
    fotoMiniatura: null,
    ...cambios,
  };
}

function linea(
  varianteId: number,
  cantidad: number,
  cambios: Partial<LineaCarrito> = {},
): LineaCarrito {
  return { ...datos(varianteId), cantidad, noDisponible: false, ...cambios };
}

function variante(varianteId: number, cambios: Partial<VarianteCarrito> = {}): VarianteCarrito {
  return { ...datos(varianteId), precioNormal: 1000, descuentoPorcentaje: null, ...cambios };
}

describe('agregarLinea', function () {
  it('agrega una línea nueva con la cantidad pedida', function () {
    const resultado = agregarLinea([], datos(1), 2);

    expect(resultado).toMatchObject({
      agregado: true,
      limitada: false,
      cantidadEnCarrito: 2,
      maximoLineas: false,
    });
    expect(resultado.lineas).toEqual([linea(1, 2)]);
  });

  it('suma a la línea existente de la misma variante y actualiza sus datos', function () {
    const resultado = agregarLinea([linea(1, 2)], datos(1, { precio: 1200 }), 2);

    expect(resultado.lineas).toEqual([linea(1, 4, { precio: 1200 })]);
  });

  it('limita al disponible y avisa', function () {
    const resultado = agregarLinea([linea(1, 4)], datos(1), 3);

    expect(resultado).toMatchObject({ agregado: true, limitada: true, cantidadEnCarrito: 5 });
  });

  it('no agrega una variante agotada', function () {
    const resultado = agregarLinea([], datos(1, { disponible: 0 }), 1);

    expect(resultado).toMatchObject({ agregado: false, limitada: true, lineas: [] });
  });

  it('admite 50 líneas distintas y avisa al intentar la 51', function () {
    const lineas = Array.from({ length: MAXIMO_LINEAS_CARRITO }, function (_valor, indice) {
      return linea(indice + 1, 1);
    });

    const resultado = agregarLinea(lineas, datos(51), 1);

    expect(MAXIMO_LINEAS_CARRITO).toBe(50);
    expect(resultado).toMatchObject({ agregado: false, maximoLineas: true });
    expect(resultado.lineas).toHaveLength(50);
    expect(agregarLinea(lineas, datos(3), 1).agregado).toBe(true);
  });
});

describe('totales', function () {
  it('suma en centavos enteros: 3 × 0,1 da exactamente 0,3', function () {
    expect(0.1 + 0.1 + 0.1).not.toBe(0.3);
    expect(calcularTotales([linea(1, 3, { precio: 0.1 })])).toEqual({ unidades: 3, total: 0.3 });
    expect(
      calcularTotales([linea(1, 1, { precio: 0.1 }), linea(2, 1, { precio: 0.2 })]).total,
    ).toBe(0.3);
  });

  it('las líneas no disponibles quedan fuera de unidades y total', function () {
    expect(
      calcularTotales([linea(1, 2, { precio: 14500.5 }), linea(2, 4, { noDisponible: true })]),
    ).toEqual({ unidades: 2, total: 29001 });
  });
});

describe('cambiarCantidadLinea y quitarLinea', function () {
  it('limita la cantidad entre 1 y el disponible', function () {
    expect(cambiarCantidadLinea([linea(1, 2)], 1, 9)[0].cantidad).toBe(5);
    expect(cambiarCantidadLinea([linea(1, 2)], 1, 0)[0].cantidad).toBe(1);
    expect(cambiarCantidadLinea([linea(1, 2)], 1, 3)[0].cantidad).toBe(3);
  });

  it('quita la línea de la variante', function () {
    expect(quitarLinea([linea(1, 2), linea(2, 1)], 1)).toEqual([linea(2, 1)]);
  });
});

describe('aplicarRevalidacion', function () {
  it('actualiza el precio, limita la cantidad y marca las que desaparecieron', function () {
    const resultado = aplicarRevalidacion(
      [
        linea(1, 2),
        linea(2, 4, { variante: 'Azul', nombre: 'Toalla' }),
        linea(3, 1, { nombre: 'Olla' }),
      ],
      [
        variante(1, { precio: 1500 }),
        variante(2, { disponible: 2, variante: 'Azul', nombre: 'Toalla' }),
      ],
    );

    expect(resultado.cambios).toEqual([
      { tipo: 'precio', nombre: 'Producto 1', anterior: 1000, nuevo: 1500 },
      { tipo: 'cantidad', nombre: 'Toalla (Azul)', cantidad: 2 },
      { tipo: 'noDisponible', nombre: 'Olla' },
    ]);
    expect(resultado.lineas).toEqual([
      linea(1, 2, { precio: 1500 }),
      linea(2, 2, { disponible: 2, variante: 'Azul', nombre: 'Toalla' }),
      linea(3, 1, { nombre: 'Olla', noDisponible: true }),
    ]);
    expect(describirCambio(resultado.cambios[0]).replace(/\s/g, ' ')).toBe(
      'el precio de Producto 1 cambió de $ 1.000 a $ 1.500',
    );
    expect(describirCambio(resultado.cambios[1])).toBe(
      'la cantidad de Toalla (Azul) se limitó a 2',
    );
    expect(describirCambio(resultado.cambios[2])).toBe('Olla ya no está disponible');
  });

  it('una variante agotada queda no disponible y una que vuelve se recupera sin avisar', function () {
    const resultado = aplicarRevalidacion(
      [linea(1, 2), linea(2, 1, { noDisponible: true })],
      [variante(1, { disponible: 0 }), variante(2)],
    );

    expect(resultado.cambios).toEqual([{ tipo: 'noDisponible', nombre: 'Producto 1' }]);
    expect(resultado.lineas[0].noDisponible).toBe(true);
    expect(resultado.lineas[1]).toEqual(linea(2, 1));
  });

  it('sin cambios no avisa nada', function () {
    expect(aplicarRevalidacion([linea(1, 2)], [variante(1)]).cambios).toEqual([]);
  });
});
