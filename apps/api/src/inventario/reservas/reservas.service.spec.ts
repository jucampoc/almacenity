import { Test } from '@nestjs/testing';
import type { ErrorStockInsuficiente } from '@almacenity/tipos';
import { Prisma } from '../../generated/prisma/client';
import type { Transaccion, VarianteBloqueada } from '../movimientos/movimientos.repository';
import { ReservasRepository } from './reservas.repository';
import {
  MENSAJE_STOCK_INSUFICIENTE,
  ReservasService,
  StockInsuficienteException,
} from './reservas.service';

const TX = {} as Transaccion;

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

async function capturar(promesa: Promise<unknown>): Promise<unknown> {
  try {
    await promesa;
  } catch (error) {
    return error;
  }
  throw new Error('Se esperaba un error');
}

describe('ReservasService', function () {
  let servicio: ReservasService;
  const repositorio = {
    bloquearVariantes: jest.fn<Promise<VarianteBloqueada[]>, [Transaccion, number[]]>(),
    actualizarReservado: jest.fn<Promise<void>, [Transaccion, number, number]>(),
  };

  beforeEach(async function () {
    Object.values(repositorio).forEach(function (simulado) {
      simulado.mockReset();
    });
    repositorio.actualizarReservado.mockResolvedValue(undefined);
    const modulo = await Test.createTestingModule({
      providers: [ReservasService, { provide: ReservasRepository, useValue: repositorio }],
    }).compile();
    servicio = modulo.get(ReservasService);
  });

  describe('reservar', function () {
    it('bloquea una sola vez en orden ascendente y acumula las variantes repetidas', async function () {
      repositorio.bloquearVariantes.mockResolvedValue([
        crearVariante(1, { stockReservado: 2 }),
        crearVariante(3),
      ]);

      await servicio.reservar(TX, [
        { varianteId: 3, cantidad: 4 },
        { varianteId: 1, cantidad: 3 },
        { varianteId: 3, cantidad: 5 },
      ]);

      expect(repositorio.bloquearVariantes).toHaveBeenCalledTimes(1);
      expect(repositorio.bloquearVariantes).toHaveBeenCalledWith(TX, [1, 3]);
      expect(repositorio.actualizarReservado.mock.calls).toEqual([
        [TX, 1, 5],
        [TX, 3, 9],
      ]);
    });

    it('rechaza la suma de líneas repetidas que supera el disponible', async function () {
      repositorio.bloquearVariantes.mockResolvedValue([crearVariante(1, { stockReservado: 4 })]);

      const error = await capturar(
        servicio.reservar(TX, [
          { varianteId: 1, cantidad: 4 },
          { varianteId: 1, cantidad: 3 },
        ]),
      );

      expect(error).toBeInstanceOf(StockInsuficienteException);
      expect((error as StockInsuficienteException).lineas).toEqual([
        { varianteId: 1, nombre: 'Producto 1', solicitado: 7, disponible: 6, motivo: 'stock' },
      ]);
      expect(repositorio.actualizarReservado).not.toHaveBeenCalled();
    });

    it('reúne todas las líneas que fallan y no reserva ninguna', async function () {
      repositorio.bloquearVariantes.mockResolvedValue([
        crearVariante(1, { stockActual: 2 }),
        crearVariante(2),
        crearVariante(3, {
          stockActual: 5,
          stockReservado: 4,
          nombre: 'Azul',
          productoNombre: 'Toalla',
          manejaVariantes: true,
        }),
      ]);

      const error = await capturar(
        servicio.reservar(TX, [
          { varianteId: 1, cantidad: 3 },
          { varianteId: 2, cantidad: 1 },
          { varianteId: 3, cantidad: 2 },
        ]),
      );

      expect(error).toBeInstanceOf(StockInsuficienteException);
      const cuerpo = (error as StockInsuficienteException).getResponse() as ErrorStockInsuficiente;
      expect(cuerpo).toEqual({
        statusCode: 409,
        message: MENSAJE_STOCK_INSUFICIENTE,
        error: 'Conflict',
        lineas: [
          { varianteId: 1, nombre: 'Producto 1', solicitado: 3, disponible: 2, motivo: 'stock' },
          { varianteId: 3, nombre: 'Toalla (Azul)', solicitado: 2, disponible: 1, motivo: 'stock' },
        ],
      });
      expect(repositorio.actualizarReservado).not.toHaveBeenCalled();
    });

    it('marca como no disponibles las variantes inactivas, de productos inactivos o inexistentes', async function () {
      repositorio.bloquearVariantes.mockResolvedValue([
        crearVariante(1, { activa: false }),
        crearVariante(2, { productoActivo: false }),
        crearVariante(3),
      ]);

      const error = await capturar(
        servicio.reservar(TX, [
          { varianteId: 1, cantidad: 1 },
          { varianteId: 2, cantidad: 1 },
          { varianteId: 3, cantidad: 1 },
          { varianteId: 9, cantidad: 1 },
        ]),
      );

      expect((error as StockInsuficienteException).lineas).toEqual([
        {
          varianteId: 1,
          nombre: 'Producto 1',
          solicitado: 1,
          disponible: 0,
          motivo: 'no_disponible',
        },
        {
          varianteId: 2,
          nombre: 'Producto 2',
          solicitado: 1,
          disponible: 0,
          motivo: 'no_disponible',
        },
        {
          varianteId: 9,
          nombre: 'Variante 9',
          solicitado: 1,
          disponible: 0,
          motivo: 'no_disponible',
        },
      ]);
      expect(repositorio.actualizarReservado).not.toHaveBeenCalled();
    });

    it('permite reservar exactamente todo el disponible', async function () {
      repositorio.bloquearVariantes.mockResolvedValue([crearVariante(1, { stockReservado: 7 })]);

      const bloqueadas = await servicio.reservar(TX, [{ varianteId: 1, cantidad: 3 }]);

      expect(repositorio.actualizarReservado).toHaveBeenCalledWith(TX, 1, 10);
      expect(bloqueadas[0].stockReservado).toBe(10);
    });
  });

  describe('liberar', function () {
    it('resta lo reservado acumulando las variantes repetidas', async function () {
      repositorio.bloquearVariantes.mockResolvedValue([
        crearVariante(1, { stockReservado: 5 }),
        crearVariante(2, { stockReservado: 2 }),
      ]);

      await servicio.liberar(TX, [
        { varianteId: 2, cantidad: 2 },
        { varianteId: 1, cantidad: 1 },
        { varianteId: 1, cantidad: 3 },
      ]);

      expect(repositorio.bloquearVariantes).toHaveBeenCalledWith(TX, [1, 2]);
      expect(repositorio.actualizarReservado.mock.calls).toEqual([
        [TX, 1, 1],
        [TX, 2, 0],
      ]);
    });

    it('nunca deja el reservado negativo: lanza un error interno', async function () {
      repositorio.bloquearVariantes.mockResolvedValue([crearVariante(1, { stockReservado: 2 })]);

      const error = await capturar(servicio.liberar(TX, [{ varianteId: 1, cantidad: 3 }]));

      expect(error).toBeInstanceOf(Error);
      expect(error).not.toBeInstanceOf(StockInsuficienteException);
      expect(repositorio.actualizarReservado).not.toHaveBeenCalled();
    });

    it('lanza un error interno si la variante no existe', async function () {
      repositorio.bloquearVariantes.mockResolvedValue([]);

      await expect(servicio.liberar(TX, [{ varianteId: 4, cantidad: 1 }])).rejects.toThrow(
        'no existe',
      );
    });
  });
});
