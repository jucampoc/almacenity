import { crearLineaCarrito } from '../pruebas/catalogo';
import { aplicarConflicto, lineasDesdePedido } from './lineasPedido';

describe('lineasDesdePedido', function () {
  const LINEAS = [
    {
      varianteId: 1,
      codigo: 'P-001',
      nombre: 'Escoba plástica',
      variante: null,
      cantidad: 3,
      precioUnitario: 9900,
      subtotal: 29700,
    },
    {
      varianteId: 8,
      codigo: 'P-007',
      nombre: 'Toalla de baño',
      variante: 'Azul',
      cantidad: 2,
      precioUnitario: 22000,
      subtotal: 44000,
    },
  ];

  it('usa el precio copiado y permite hasta la cantidad actual más el disponible', function () {
    const lineas = lineasDesdePedido(LINEAS, [
      {
        varianteId: 1,
        productoId: 10,
        codigo: 'P-001',
        nombre: 'Escoba plástica',
        variante: null,
        codigoVariante: null,
        precio: 10500,
        precioNormal: 10500,
        descuentoPorcentaje: null,
        disponible: 37,
        fotoMiniatura: '/escoba.webp',
      },
    ]);

    expect(lineas[0]).toMatchObject({
      varianteId: 1,
      productoId: 10,
      precio: 9900,
      cantidad: 3,
      disponible: 40,
      fotoMiniatura: '/escoba.webp',
      precioCopiado: true,
      noDisponible: false,
    });
    expect(lineas[1]).toMatchObject({ varianteId: 8, precio: 22000, cantidad: 2, disponible: 2 });
  });
});

describe('aplicarConflicto con cantidades previas', function () {
  it('el máximo de una línea existente es lo que ya tenía más lo disponible', function () {
    const lineas = [
      crearLineaCarrito({ varianteId: 8, cantidad: 6, disponible: 9 }),
      crearLineaCarrito({ varianteId: 5, cantidad: 3, disponible: 3 }),
    ];

    const resultado = aplicarConflicto(
      lineas,
      {
        tipo: 'stock',
        lineas: [
          { varianteId: 8, nombre: 'Toalla', solicitado: 4, disponible: 1, motivo: 'stock' },
          { varianteId: 5, nombre: 'Canasta', solicitado: 3, disponible: 0, motivo: 'stock' },
        ],
      },
      new Map([[8, 2]]),
    );

    expect(resultado[0]).toMatchObject({ disponible: 3, cantidad: 3, noDisponible: false });
    expect(resultado[1]).toMatchObject({ disponible: 0, noDisponible: true });
  });
});
