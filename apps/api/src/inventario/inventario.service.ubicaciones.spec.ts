import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Prisma } from '../generated/prisma/client';
import { InventarioRepository, type ProductoConRelaciones } from './inventario.repository';
import { InventarioService } from './inventario.service';

const AHORA = new Date('2026-10-06T17:00:00.000Z');
const TX = { soy: 'transaccion' };

function crearUbicacion(id: number, cuarto: string, caja: string, productos = 0) {
  return { id, cuarto, caja, creadoEn: AHORA, actualizadoEn: AHORA, _count: { productos } };
}

function crearProducto(ubicacionId: number | null) {
  return {
    id: 6,
    codigo: 'P-006',
    nombre: 'Cortina de baño',
    descripcion: null,
    categoriaId: 1,
    ubicacionId,
    manejaVariantes: false,
    activo: true,
    creadoEn: AHORA,
    actualizadoEn: AHORA,
  };
}

function crearDetalle(ubicacion: ReturnType<typeof crearUbicacion> | null): ProductoConRelaciones {
  return {
    ...crearProducto(ubicacion ? ubicacion.id : null),
    categoria: { id: 1, nombre: 'Hogar', creadoEn: AHORA, actualizadoEn: AHORA },
    ubicacion,
    variantes: [],
    fotos: [],
    precios: [],
  };
}

function crearErrorUnicoUbicacion() {
  return new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: '7.10.0',
    meta: {
      driverAdapterError: {
        name: 'DriverAdapterError',
        cause: {
          kind: 'UniqueConstraintViolation',
          constraint: { index: 'ubicaciones_cuarto_caja_key' },
          table: 'ubicaciones',
        },
      },
    },
  });
}

describe('InventarioService (ubicaciones)', function () {
  let servicio: InventarioService;
  const repositorio = {
    listarProductos: jest.fn(),
    listarUbicaciones: jest.fn(),
    buscarProductoExistente: jest.fn(),
    buscarProductoPorId: jest.fn(),
    enTransaccion: jest.fn(),
    buscarUbicacion: jest.fn(),
    crearUbicacion: jest.fn(),
    asignarUbicacionProducto: jest.fn(),
    quitarUbicacionProducto: jest.fn(),
  };

  beforeEach(async function () {
    Object.values(repositorio).forEach(function (simulado) {
      simulado.mockReset();
    });
    repositorio.enTransaccion.mockImplementation(function (operacion: (tx: unknown) => unknown) {
      return operacion(TX);
    });
    repositorio.buscarProductoExistente.mockResolvedValue(crearProducto(null));
    repositorio.buscarProductoPorId.mockResolvedValue(
      crearDetalle(crearUbicacion(2, 'Cuarto 1', 'Caja 2')),
    );
    repositorio.listarProductos.mockResolvedValue([]);
    const modulo = await Test.createTestingModule({
      providers: [InventarioService, { provide: InventarioRepository, useValue: repositorio }],
    }).compile();
    servicio = modulo.get(InventarioService);
  });

  describe('listarUbicaciones', function () {
    it('devuelve el conteo y ordena por cuarto y caja en orden natural', async function () {
      repositorio.listarUbicaciones.mockResolvedValue([
        crearUbicacion(1, 'Cuarto 1', 'Caja 10', 1),
        crearUbicacion(2, 'Cuarto 2', 'Caja 1', 0),
        crearUbicacion(3, 'Cuarto 1', 'Caja 2', 3),
      ]);

      expect(await servicio.listarUbicaciones()).toEqual([
        { id: 3, cuarto: 'Cuarto 1', caja: 'Caja 2', productos: 3 },
        { id: 1, cuarto: 'Cuarto 1', caja: 'Caja 10', productos: 1 },
        { id: 2, cuarto: 'Cuarto 2', caja: 'Caja 1', productos: 0 },
      ]);
    });
  });

  describe('listarProductos', function () {
    it('responde 400 con ubicacionId y sinUbicacion juntos', async function () {
      await expect(
        servicio.listarProductos({ ubicacionId: 2, sinUbicacion: true }),
      ).rejects.toThrow(
        new BadRequestException('Filtra por ubicacionId o por sinUbicacion, no por los dos'),
      );
      expect(repositorio.listarProductos).not.toHaveBeenCalled();
    });

    it('acepta cada filtro por separado', async function () {
      await servicio.listarProductos({ ubicacionId: 2 });
      await servicio.listarProductos({ sinUbicacion: true });

      expect(repositorio.listarProductos).toHaveBeenCalledTimes(2);
    });
  });

  describe('asignarUbicacion', function () {
    it('responde 404 si el producto no existe', async function () {
      repositorio.buscarProductoExistente.mockResolvedValue(null);

      await expect(
        servicio.asignarUbicacion(9, { cuarto: 'Cuarto 1', caja: 'Caja 2' }),
      ).rejects.toThrow(new NotFoundException('El producto no existe'));
      expect(repositorio.enTransaccion).not.toHaveBeenCalled();
    });

    it('reutiliza una ubicación existente con otras mayúsculas y normaliza la búsqueda', async function () {
      repositorio.buscarUbicacion.mockResolvedValue(crearUbicacion(2, 'Cuarto 1', 'Caja 2'));

      const producto = await servicio.asignarUbicacion(6, {
        cuarto: '  cuarto   1 ',
        caja: 'CAJA 2',
      });

      expect(repositorio.buscarUbicacion).toHaveBeenCalledWith(TX, {
        cuarto: 'cuarto 1',
        caja: 'CAJA 2',
      });
      expect(repositorio.crearUbicacion).not.toHaveBeenCalled();
      expect(repositorio.asignarUbicacionProducto).toHaveBeenCalledWith(TX, 6, 2);
      expect(producto.ubicacion).toEqual({ id: 2, cuarto: 'Cuarto 1', caja: 'Caja 2' });
    });

    it('crea la ubicación si no existe y la asigna', async function () {
      repositorio.buscarUbicacion.mockResolvedValue(null);
      repositorio.crearUbicacion.mockResolvedValue(crearUbicacion(5, 'Cuarto 3', 'Caja 1'));

      await servicio.asignarUbicacion(6, { cuarto: 'Cuarto 3 ', caja: ' Caja  1' });

      expect(repositorio.crearUbicacion).toHaveBeenCalledWith(TX, {
        cuarto: 'Cuarto 3',
        caja: 'Caja 1',
      });
      expect(repositorio.asignarUbicacionProducto).toHaveBeenCalledWith(TX, 6, 5);
    });

    it('la misma ubicación que ya tiene responde sin cambios', async function () {
      repositorio.buscarProductoExistente.mockResolvedValue(crearProducto(2));
      repositorio.buscarUbicacion.mockResolvedValue(crearUbicacion(2, 'Cuarto 1', 'Caja 2'));

      const producto = await servicio.asignarUbicacion(6, { cuarto: 'Cuarto 1', caja: 'Caja 2' });

      expect(repositorio.asignarUbicacionProducto).not.toHaveBeenCalled();
      expect(producto.ubicacion?.id).toBe(2);
    });

    it('un producto inactivo también se puede ubicar', async function () {
      repositorio.buscarProductoExistente.mockResolvedValue({
        ...crearProducto(null),
        activo: false,
      });
      repositorio.buscarUbicacion.mockResolvedValue(crearUbicacion(2, 'Cuarto 1', 'Caja 2'));

      await servicio.asignarUbicacion(6, { cuarto: 'Cuarto 1', caja: 'Caja 2' });

      expect(repositorio.asignarUbicacionProducto).toHaveBeenCalledWith(TX, 6, 2);
    });

    it('si la creación falla por P2002 reintenta, encuentra la existente y la asigna', async function () {
      repositorio.buscarUbicacion
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(crearUbicacion(7, 'Cuarto 9', 'Caja 9'));
      repositorio.crearUbicacion.mockRejectedValueOnce(crearErrorUnicoUbicacion());

      await servicio.asignarUbicacion(6, { cuarto: 'Cuarto 9', caja: 'Caja 9' });

      expect(repositorio.enTransaccion).toHaveBeenCalledTimes(2);
      expect(repositorio.crearUbicacion).toHaveBeenCalledTimes(1);
      expect(repositorio.asignarUbicacionProducto).toHaveBeenCalledTimes(1);
      expect(repositorio.asignarUbicacionProducto).toHaveBeenCalledWith(TX, 6, 7);
    });

    it('otros errores no se reintentan', async function () {
      const error = new Error('conexión perdida');
      repositorio.buscarUbicacion.mockResolvedValue(null);
      repositorio.crearUbicacion.mockRejectedValue(error);

      await expect(
        servicio.asignarUbicacion(6, { cuarto: 'Cuarto 9', caja: 'Caja 9' }),
      ).rejects.toBe(error);
      expect(repositorio.enTransaccion).toHaveBeenCalledTimes(1);
    });
  });

  describe('quitarUbicacion', function () {
    it('deja el producto sin ubicación', async function () {
      repositorio.buscarProductoExistente.mockResolvedValue(crearProducto(2));
      repositorio.buscarProductoPorId.mockResolvedValue(crearDetalle(null));

      const producto = await servicio.quitarUbicacion(6);

      expect(repositorio.quitarUbicacionProducto).toHaveBeenCalledWith(6);
      expect(producto.ubicacion).toBeNull();
    });

    it('sin ubicación no hace cambios', async function () {
      repositorio.buscarProductoPorId.mockResolvedValue(crearDetalle(null));

      await servicio.quitarUbicacion(6);

      expect(repositorio.quitarUbicacionProducto).not.toHaveBeenCalled();
    });

    it('responde 404 si el producto no existe', async function () {
      repositorio.buscarProductoExistente.mockResolvedValue(null);

      await expect(servicio.quitarUbicacion(9)).rejects.toThrow(
        new NotFoundException('El producto no existe'),
      );
    });
  });
});
