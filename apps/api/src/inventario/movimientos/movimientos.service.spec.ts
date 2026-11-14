import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Prisma } from '../../generated/prisma/client';
import {
  MovimientosRepository,
  type DatosMovimiento,
  type Transaccion,
  type VarianteBloqueada,
} from './movimientos.repository';
import { MovimientosService } from './movimientos.service';

const TX = {} as Transaccion;
const FECHA = new Date('2026-10-07T12:00:00.000Z');

function crearVariante(id: number, cambios: Partial<VarianteBloqueada> = {}): VarianteBloqueada {
  return {
    id,
    nombre: 'Única',
    stockActual: 10,
    stockReservado: 0,
    costoPromedio: new Prisma.Decimal('100'),
    activa: true,
    productoId: id * 10,
    productoCodigo: `P-${id}`,
    productoNombre: `Producto ${id}`,
    productoActivo: true,
    manejaVariantes: false,
    ...cambios,
  };
}

describe('MovimientosService', function () {
  let servicio: MovimientosService;
  let siguienteId: number;
  const repositorio = {
    enTransaccion: jest.fn<Promise<unknown>, [(tx: Transaccion) => Promise<unknown>]>(),
    bloquearVariantes: jest.fn<Promise<VarianteBloqueada[]>, [Transaccion, number[]]>(),
    actualizarStock: jest.fn<Promise<void>, [Transaccion, number, number, Prisma.Decimal]>(),
    crearMovimiento: jest.fn<Promise<unknown>, [Transaccion, DatosMovimiento]>(),
  };

  beforeEach(async function () {
    siguienteId = 1;
    Object.values(repositorio).forEach(function (simulado) {
      simulado.mockReset();
    });
    repositorio.enTransaccion.mockImplementation(function (operacion) {
      return operacion(TX);
    });
    repositorio.actualizarStock.mockResolvedValue(undefined);
    repositorio.crearMovimiento.mockImplementation(function (_tx, datos) {
      const id = siguienteId;
      siguienteId += 1;
      return Promise.resolve({ ...datos, id, fecha: FECHA });
    });
    const modulo = await Test.createTestingModule({
      providers: [MovimientosService, { provide: MovimientosRepository, useValue: repositorio }],
    }).compile();
    servicio = modulo.get(MovimientosService);
  });

  it('bloquea las variantes una sola vez y en orden ascendente', async function () {
    repositorio.bloquearVariantes.mockResolvedValue([crearVariante(1), crearVariante(3)]);

    await servicio.registrarEntrada(
      {
        lineas: [
          { varianteId: 3, cantidad: 1, costoUnitario: 100 },
          { varianteId: 1, cantidad: 1, costoUnitario: 100 },
          { varianteId: 3, cantidad: 1, costoUnitario: 100 },
        ],
      },
      2,
    );

    expect(repositorio.bloquearVariantes).toHaveBeenCalledWith(TX, [1, 3]);
  });

  it('acumula el stock y el costo cuando una variante aparece en varias líneas', async function () {
    repositorio.bloquearVariantes.mockResolvedValue([crearVariante(1)]);

    const registrados = await servicio.registrarEntrada(
      {
        lineas: [
          { varianteId: 1, cantidad: 10, costoUnitario: 200 },
          { varianteId: 1, cantidad: 5, costoUnitario: 50 },
        ],
      },
      2,
    );

    expect(
      registrados.map(function (movimiento) {
        return [movimiento.stockResultante, movimiento.costoPromedioResultante];
      }),
    ).toEqual([
      [20, 150],
      [25, 130],
    ]);
    expect(
      repositorio.actualizarStock.mock.calls.map(function (llamada) {
        return [llamada[1], llamada[2], llamada[3].toString()];
      }),
    ).toEqual([
      [1, 20, '150'],
      [1, 25, '130'],
    ]);
  });

  it('registra usuario, origen persona, tipo entrada y el motivo por defecto o la nota', async function () {
    repositorio.bloquearVariantes.mockResolvedValue([crearVariante(1)]);

    const [sinNota] = await servicio.registrarEntrada(
      { lineas: [{ varianteId: 1, cantidad: 2, costoUnitario: 100 }] },
      7,
    );
    await servicio.registrarEntrada(
      { lineas: [{ varianteId: 1, cantidad: 2, costoUnitario: 100 }], nota: '  Factura 123 ' },
      7,
    );

    const [primera, segunda] = repositorio.crearMovimiento.mock.calls.map(function (llamada) {
      return llamada[1];
    });
    expect(primera).toMatchObject({
      usuarioId: 7,
      origen: 'persona',
      tipo: 'entrada',
      cantidad: 2,
      motivo: 'Entrada de mercancía',
      pedidoId: null,
    });
    expect(primera.costoUnitario?.toString()).toBe('100');
    expect(segunda.motivo).toBe('Factura 123');
    expect(sinNota).toMatchObject({
      producto: { id: 10, codigo: 'P-1', nombre: 'Producto 1' },
      variante: 'Única',
      costoUnitario: 100,
      fecha: '2026-10-07T12:00:00.000Z',
    });
  });

  it.each([
    ['inexistente', [], 'La variante 1 no existe'],
    [
      'de un producto inactivo',
      [crearVariante(1, { productoActivo: false, productoNombre: 'Escoba' })],
      'El producto Escoba está inactivo',
    ],
    [
      'inactiva',
      [crearVariante(1, { activa: false, nombre: 'Azul', productoNombre: 'Toalla' })],
      'La variante Azul del producto Toalla está inactiva',
    ],
  ])(
    'rechaza una variante %s sin escribir nada',
    async function (_caso: string, bloqueadas: VarianteBloqueada[], mensaje: string) {
      repositorio.bloquearVariantes.mockResolvedValue(bloqueadas);

      await expect(
        servicio.registrarEntrada(
          { lineas: [{ varianteId: 1, cantidad: 1, costoUnitario: 1 }] },
          2,
        ),
      ).rejects.toThrow(new BadRequestException(mensaje));
      expect(repositorio.actualizarStock).not.toHaveBeenCalled();
      expect(repositorio.crearMovimiento).not.toHaveBeenCalled();
    },
  );

  describe('artículos inactivos en devoluciones aprobadas', function () {
    const LINEAS_DEVOLUCION = [
      { varianteId: 1, tipo: 'devolucion' as const, cantidad: 2, pedidoId: 9 },
      { varianteId: 1, tipo: 'merma' as const, cantidad: -2, pedidoId: 9 },
    ];

    it.each([
      ['un producto inactivo', { productoActivo: false }],
      ['una variante inactiva', { activa: false }],
    ])(
      'con permitirInactiva registra devolución y merma sobre %s sin cambiar el stock',
      async function (_caso: string, cambios: Partial<VarianteBloqueada>) {
        repositorio.bloquearVariantes.mockResolvedValue([crearVariante(1, cambios)]);

        const registrados = await servicio.aplicarMovimientos(
          TX,
          LINEAS_DEVOLUCION.map(function (linea) {
            return { ...linea, permitirInactiva: true };
          }),
          { usuarioId: 2, origen: 'persona' },
        );

        expect(repositorio.bloquearVariantes).toHaveBeenCalledWith(TX, [1]);
        expect(
          registrados.map(function (movimiento) {
            return [movimiento.tipo, movimiento.cantidad, movimiento.stockResultante];
          }),
        ).toEqual([
          ['devolucion', 2, 12],
          ['merma', -2, 10],
        ]);
        expect(repositorio.actualizarStock).toHaveBeenLastCalledWith(
          TX,
          1,
          10,
          new Prisma.Decimal('100'),
        );
      },
    );

    it.each([
      [
        'un producto inactivo',
        { productoActivo: false, productoNombre: 'Escoba' },
        'El producto Escoba está inactivo',
      ],
      [
        'una variante inactiva',
        { activa: false, nombre: 'Azul', productoNombre: 'Toalla' },
        'La variante Azul del producto Toalla está inactiva',
      ],
    ])(
      'sin permitirInactiva, devolución y merma sobre %s se rechazan sin escribir',
      async function (_caso: string, cambios: Partial<VarianteBloqueada>, mensaje: string) {
        repositorio.bloquearVariantes.mockResolvedValue([crearVariante(1, cambios)]);

        await expect(
          servicio.aplicarMovimientos(TX, LINEAS_DEVOLUCION, { usuarioId: 2, origen: 'persona' }),
        ).rejects.toThrow(new BadRequestException(mensaje));
        expect(repositorio.actualizarStock).not.toHaveBeenCalled();
        expect(repositorio.crearMovimiento).not.toHaveBeenCalled();
      },
    );

    it('las entradas, salidas y ajustes ordinarios ignoran permitirInactiva y siguen rechazando', async function () {
      repositorio.bloquearVariantes.mockResolvedValue([
        crearVariante(1, { activa: false, nombre: 'Azul', productoNombre: 'Toalla' }),
      ]);
      const mensaje = new BadRequestException('La variante Azul del producto Toalla está inactiva');
      const extra = { permitirInactiva: true };

      await expect(
        servicio.registrarEntrada(
          { lineas: [{ varianteId: 1, cantidad: 1, costoUnitario: 1, ...extra }] },
          2,
        ),
      ).rejects.toThrow(mensaje);
      await expect(
        servicio.registrarSalida(
          { lineas: [{ varianteId: 1, cantidad: 1, ...extra }], motivo: 'Daño' },
          2,
        ),
      ).rejects.toThrow(mensaje);
      await expect(
        servicio.registrarAjuste(
          { lineas: [{ varianteId: 1, stockContado: 4, ...extra }], motivo: 'Conteo' },
          2,
        ),
      ).rejects.toThrow(mensaje);
      expect(repositorio.crearMovimiento).not.toHaveBeenCalled();
    });
  });

  it('el método central impide que el stock quede negativo', async function () {
    repositorio.bloquearVariantes.mockResolvedValue([crearVariante(1, { stockActual: 3 })]);

    await expect(
      servicio.aplicarMovimientos(TX, [{ varianteId: 1, tipo: 'salida', cantidad: -4 }], {
        usuarioId: 2,
        origen: 'persona',
      }),
    ).rejects.toThrow(new BadRequestException('No hay stock suficiente de Producto 1: quedan 3'));
    expect(repositorio.actualizarStock).not.toHaveBeenCalled();
  });

  it('las líneas que no son entrada no cambian el costo promedio', async function () {
    repositorio.bloquearVariantes.mockResolvedValue([crearVariante(1, { stockActual: 3 })]);

    const [movimiento] = await servicio.aplicarMovimientos(
      TX,
      [{ varianteId: 1, tipo: 'salida', cantidad: -2, motivo: 'Prueba' }],
      { usuarioId: 2, origen: 'persona' },
    );

    expect(movimiento).toMatchObject({ stockResultante: 1, costoPromedioResultante: 100 });
  });

  describe('salidas', function () {
    it('resta, registra la cantidad negativa y el costo promedio vigente sin cambiarlo', async function () {
      repositorio.bloquearVariantes.mockResolvedValue([
        crearVariante(1, { stockActual: 10, costoPromedio: new Prisma.Decimal('6500.50') }),
      ]);

      const [movimiento] = await servicio.registrarSalida(
        { lineas: [{ varianteId: 1, cantidad: 4 }], motivo: '  Venta de mostrador ' },
        7,
      );

      const datos = repositorio.crearMovimiento.mock.calls[0][1];
      expect(datos).toMatchObject({
        tipo: 'salida',
        cantidad: -4,
        stockResultante: 6,
        motivo: 'Venta de mostrador',
        usuarioId: 7,
        origen: 'persona',
      });
      expect(datos.costoUnitario?.toString()).toBe('6500.5');
      expect(repositorio.actualizarStock.mock.calls[0][3].toString()).toBe('6500.5');
      expect(movimiento).toMatchObject({
        cantidad: -4,
        costoUnitario: 6500.5,
        costoPromedioResultante: 6500.5,
      });
    });

    it('acumula la misma variante en varias líneas', async function () {
      repositorio.bloquearVariantes.mockResolvedValue([crearVariante(1, { stockActual: 10 })]);

      const registrados = await servicio.registrarSalida(
        {
          lineas: [
            { varianteId: 1, cantidad: 3 },
            { varianteId: 1, cantidad: 2 },
          ],
          motivo: 'Daño',
        },
        7,
      );

      expect(
        registrados.map(function (movimiento) {
          return movimiento.stockResultante;
        }),
      ).toEqual([7, 5]);
    });

    it('rechaza dejar el stock negativo con el mensaje de stock', async function () {
      repositorio.bloquearVariantes.mockResolvedValue([
        crearVariante(1, {
          stockActual: 3,
          manejaVariantes: true,
          nombre: 'Azul',
          productoNombre: 'Toalla',
        }),
      ]);

      await expect(
        servicio.registrarSalida({ lineas: [{ varianteId: 1, cantidad: 4 }], motivo: 'Daño' }, 7),
      ).rejects.toThrow(
        new BadRequestException('No hay stock suficiente de Toalla (Azul): quedan 3'),
      );
      expect(repositorio.crearMovimiento).not.toHaveBeenCalled();
    });

    it('rechaza invadir lo reservado con el mensaje de reserva', async function () {
      repositorio.bloquearVariantes.mockResolvedValue([
        crearVariante(1, { stockActual: 12, stockReservado: 10, productoNombre: 'Cubiertos' }),
      ]);

      await expect(
        servicio.registrarSalida({ lineas: [{ varianteId: 1, cantidad: 3 }], motivo: 'Daño' }, 7),
      ).rejects.toThrow(
        new BadRequestException(
          'Solo hay 2 unidades disponibles de Cubiertos; 10 están reservadas para pedidos',
        ),
      );
    });

    it('rechaza una salida sobre una variante inactiva', async function () {
      repositorio.bloquearVariantes.mockResolvedValue([
        crearVariante(1, { activa: false, nombre: 'Azul', productoNombre: 'Toalla' }),
      ]);

      await expect(
        servicio.registrarSalida({ lineas: [{ varianteId: 1, cantidad: 1 }], motivo: 'Daño' }, 7),
      ).rejects.toThrow(
        new BadRequestException('La variante Azul del producto Toalla está inactiva'),
      );
    });
  });

  describe('ajustes', function () {
    it.each([
      ['a la baja', 10, 7, -3],
      ['al alza', 10, 14, 4],
    ])(
      'calcula dentro del bloqueo la diferencia %s',
      async function (_caso: string, actual: number, contado: number, diferencia: number) {
        repositorio.bloquearVariantes.mockResolvedValue([
          crearVariante(1, { stockActual: actual }),
        ]);

        const [movimiento] = await servicio.registrarAjuste(
          { lineas: [{ varianteId: 1, stockContado: contado }], motivo: 'Conteo físico' },
          7,
        );

        expect(movimiento).toMatchObject({
          tipo: 'ajuste',
          cantidad: diferencia,
          stockResultante: contado,
          costoUnitario: 100,
          costoPromedioResultante: 100,
        });
      },
    );

    it('rechaza un ajuste sin diferencia', async function () {
      repositorio.bloquearVariantes.mockResolvedValue([
        crearVariante(1, { stockActual: 10, productoNombre: 'Escoba' }),
      ]);

      await expect(
        servicio.registrarAjuste(
          { lineas: [{ varianteId: 1, stockContado: 10 }], motivo: 'Conteo físico' },
          7,
        ),
      ).rejects.toThrow(
        new BadRequestException('Escoba ya tiene 10 unidades; no hay diferencia que ajustar'),
      );
    });

    it('rechaza una variante repetida en el ajuste sin abrir la transacción', async function () {
      await expect(
        servicio.registrarAjuste(
          {
            lineas: [
              { varianteId: 1, stockContado: 5 },
              { varianteId: 1, stockContado: 6 },
            ],
            motivo: 'Conteo físico',
          },
          7,
        ),
      ).rejects.toThrow(
        new BadRequestException('La variante 1 aparece más de una vez en el ajuste'),
      );
      expect(repositorio.enTransaccion).not.toHaveBeenCalled();
    });

    it('permite ajustar a 0 una variante inactiva y rechaza otro valor', async function () {
      repositorio.bloquearVariantes.mockResolvedValue([
        crearVariante(1, {
          stockActual: 4,
          activa: false,
          nombre: 'Azul',
          productoNombre: 'Toalla',
        }),
      ]);

      const [movimiento] = await servicio.registrarAjuste(
        { lineas: [{ varianteId: 1, stockContado: 0 }], motivo: 'Retiro de inventario' },
        7,
      );
      expect(movimiento).toMatchObject({ cantidad: -4, stockResultante: 0 });

      await expect(
        servicio.registrarAjuste(
          { lineas: [{ varianteId: 1, stockContado: 2 }], motivo: 'Conteo físico' },
          7,
        ),
      ).rejects.toThrow(
        new BadRequestException('La variante Azul del producto Toalla está inactiva'),
      );
    });

    it('un ajuste por debajo de lo reservado da el mensaje de reserva', async function () {
      repositorio.bloquearVariantes.mockResolvedValue([
        crearVariante(1, { stockActual: 10, stockReservado: 6, productoNombre: 'Escoba' }),
      ]);

      await expect(
        servicio.registrarAjuste(
          { lineas: [{ varianteId: 1, stockContado: 5 }], motivo: 'Conteo físico' },
          7,
        ),
      ).rejects.toThrow(
        new BadRequestException(
          'Solo hay 4 unidades disponibles de Escoba; 6 están reservadas para pedidos',
        ),
      );
    });
  });
});
