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
    costoPromedio: new Prisma.Decimal('100'),
    activa: true,
    productoId: id * 10,
    productoCodigo: `P-${id}`,
    productoNombre: `Producto ${id}`,
    productoActivo: true,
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
});
