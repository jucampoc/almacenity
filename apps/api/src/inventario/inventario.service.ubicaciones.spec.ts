import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Prisma } from '../generated/prisma/client';
import { InventarioRepository, type ProductoConRelaciones } from './inventario.repository';
import {
  InventarioService,
  MENSAJE_CUARTO_INEXISTENTE,
  MENSAJE_UBICACION_INEXISTENTE,
} from './inventario.service';
import { MovimientosService } from './movimientos/movimientos.service';

const AHORA = new Date('2026-10-06T17:00:00.000Z');
const TX = { soy: 'transaccion' };

function crearUbicacion(id: number, cuarto: string, caja: string, productos = 0) {
  return {
    id,
    empresaId: 1,
    cuarto,
    caja,
    creadoEn: AHORA,
    actualizadoEn: AHORA,
    _count: { productos },
  };
}

function crearProducto(ubicacionId: number | null) {
  return {
    id: 6,
    empresaId: 1,
    codigo: 'P-006',
    nombre: 'Cortina de baño',
    descripcion: null,
    categoriaId: 1,
    ubicacionId,
    manejaVariantes: false,
    activo: true,
    descuentoPorcentaje: null,
    precioMayorista: null,
    creadoEn: AHORA,
    actualizadoEn: AHORA,
  };
}

function crearDetalle(ubicacion: ReturnType<typeof crearUbicacion> | null): ProductoConRelaciones {
  return {
    ...crearProducto(ubicacion ? ubicacion.id : null),
    categoria: { id: 1, empresaId: 1, nombre: 'Hogar', creadoEn: AHORA, actualizadoEn: AHORA },
    ubicacion,
    variantes: [],
    fotos: [],
    precios: [],
  };
}

function crearCuarto(id: number, nombre: string, ubicaciones = 0) {
  return { id, nombre, creadoEn: AHORA, actualizadoEn: AHORA, _count: { ubicaciones } };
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
    bloquearUbicaciones: jest.fn(),
    listarCuartos: jest.fn(),
    buscarCuarto: jest.fn(),
    buscarCuartoPorNombre: jest.fn(),
    buscarCuartoConUbicaciones: jest.fn(),
    crearCuarto: jest.fn(),
    renombrarCuarto: jest.fn(),
    buscarUbicacionPorId: jest.fn(),
    actualizarUbicacion: jest.fn(),
    buscarUbicacionConProductos: jest.fn(),
  };

  beforeEach(async function () {
    Object.values(repositorio).forEach(function (simulado) {
      simulado.mockReset();
    });
    repositorio.enTransaccion.mockImplementation(function (operacion: (tx: unknown) => unknown) {
      return operacion(TX);
    });
    repositorio.buscarProductoExistente.mockResolvedValue(crearProducto(null));
    repositorio.buscarCuartoPorNombre.mockImplementation(function (_tx: unknown, nombre: string) {
      return Promise.resolve(
        crearCuarto(1, nombre.toLowerCase() === 'cuarto 1' ? 'Cuarto 1' : nombre),
      );
    });
    repositorio.buscarProductoPorId.mockResolvedValue(
      crearDetalle(crearUbicacion(2, 'Cuarto 1', 'Caja 2')),
    );
    repositorio.listarProductos.mockResolvedValue([]);
    const modulo = await Test.createTestingModule({
      providers: [
        InventarioService,
        { provide: InventarioRepository, useValue: repositorio },
        { provide: MovimientosService, useValue: {} },
      ],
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

      expect(repositorio.bloquearUbicaciones).toHaveBeenCalledWith(TX);
      expect(repositorio.buscarCuartoPorNombre).toHaveBeenCalledWith(TX, 'cuarto 1');
      expect(repositorio.crearCuarto).not.toHaveBeenCalled();
      expect(repositorio.buscarUbicacion).toHaveBeenCalledWith(TX, {
        cuarto: 'Cuarto 1',
        caja: 'CAJA 2',
      });
      expect(repositorio.crearUbicacion).not.toHaveBeenCalled();
      expect(repositorio.asignarUbicacionProducto).toHaveBeenCalledWith(TX, 6, 2);
      expect(producto.ubicacion).toEqual({ id: 2, cuarto: 'Cuarto 1', caja: 'Caja 2' });
    });

    it('crea la ubicación si no existe y la asigna', async function () {
      repositorio.buscarCuartoPorNombre.mockResolvedValue(null);
      repositorio.crearCuarto.mockResolvedValue(crearCuarto(3, 'Cuarto 3'));
      repositorio.buscarUbicacion.mockResolvedValue(null);
      repositorio.crearUbicacion.mockResolvedValue(crearUbicacion(5, 'Cuarto 3', 'Caja 1'));

      await servicio.asignarUbicacion(6, { cuarto: 'Cuarto 3 ', caja: ' Caja  1' });

      expect(repositorio.crearCuarto).toHaveBeenCalledWith(TX, 'Cuarto 3');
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

  describe('cuartos', function () {
    it('lista los cuartos con su cantidad de cajas en orden natural, incluidos los vacíos', async function () {
      repositorio.listarCuartos.mockResolvedValue([
        crearCuarto(2, 'Cuarto 10', 1),
        crearCuarto(1, 'Cuarto 2', 0),
      ]);

      expect(await servicio.listarCuartos()).toEqual([
        { id: 1, nombre: 'Cuarto 2', cajas: 0 },
        { id: 2, nombre: 'Cuarto 10', cajas: 1 },
      ]);
    });

    it('crea un cuarto normalizando el nombre, bajo bloqueo', async function () {
      repositorio.buscarCuartoPorNombre.mockResolvedValue(null);
      repositorio.crearCuarto.mockResolvedValue(crearCuarto(9, 'Bodega alta'));
      repositorio.buscarCuartoConUbicaciones.mockResolvedValue(crearCuarto(9, 'Bodega alta'));

      expect(await servicio.crearCuarto({ nombre: '  Bodega   alta ' })).toEqual({
        id: 9,
        nombre: 'Bodega alta',
        cajas: 0,
      });
      expect(repositorio.bloquearUbicaciones).toHaveBeenCalledWith(TX);
      expect(repositorio.crearCuarto).toHaveBeenCalledWith(TX, 'Bodega alta');
    });

    it('no crea un cuarto repetido sin distinguir mayúsculas', async function () {
      await expect(servicio.crearCuarto({ nombre: 'CUARTO 1' })).rejects.toThrow(
        new ConflictException('Ya existe el cuarto "Cuarto 1"'),
      );
      expect(repositorio.crearCuarto).not.toHaveBeenCalled();
    });

    it('renombra un cuarto y permite cambiar solo las mayúsculas', async function () {
      repositorio.buscarCuarto.mockResolvedValue(crearCuarto(1, 'Cuarto 1'));
      repositorio.buscarCuartoConUbicaciones.mockResolvedValue(crearCuarto(1, 'CUARTO 1', 3));

      expect(await servicio.renombrarCuarto(1, { nombre: 'CUARTO 1' })).toEqual({
        id: 1,
        nombre: 'CUARTO 1',
        cajas: 3,
      });
      expect(repositorio.renombrarCuarto).toHaveBeenCalledWith(TX, 1, 'CUARTO 1');
    });

    it('renombrar con el mismo nombre no escribe', async function () {
      repositorio.buscarCuarto.mockResolvedValue(crearCuarto(1, 'Cuarto 1'));
      repositorio.buscarCuartoConUbicaciones.mockResolvedValue(crearCuarto(1, 'Cuarto 1'));

      await servicio.renombrarCuarto(1, { nombre: ' Cuarto 1 ' });

      expect(repositorio.renombrarCuarto).not.toHaveBeenCalled();
    });

    it('renombrar a un nombre de otro cuarto responde 409 y un cuarto inexistente 404', async function () {
      repositorio.buscarCuarto.mockResolvedValue(crearCuarto(5, 'Cuarto 5'));

      await expect(servicio.renombrarCuarto(5, { nombre: 'cuarto 1' })).rejects.toThrow(
        new ConflictException('Ya existe el cuarto "Cuarto 1"'),
      );

      repositorio.buscarCuarto.mockResolvedValue(null);
      await expect(servicio.renombrarCuarto(99, { nombre: 'Otro' })).rejects.toThrow(
        new NotFoundException(MENSAJE_CUARTO_INEXISTENTE),
      );
      expect(repositorio.renombrarCuarto).not.toHaveBeenCalled();
    });
  });

  describe('administración de ubicaciones', function () {
    beforeEach(function () {
      repositorio.buscarCuarto.mockResolvedValue(crearCuarto(1, 'Cuarto 1'));
    });

    it('crea una caja en un cuarto existente con el nombre del cuarto registrado', async function () {
      repositorio.buscarUbicacion.mockResolvedValue(null);
      repositorio.crearUbicacion.mockResolvedValue(crearUbicacion(8, 'Cuarto 1', 'Caja 9'));
      repositorio.buscarUbicacionConProductos.mockResolvedValue(
        crearUbicacion(8, 'Cuarto 1', 'Caja 9'),
      );

      expect(await servicio.crearUbicacion({ cuartoId: 1, caja: ' Caja  9 ' })).toEqual({
        id: 8,
        cuarto: 'Cuarto 1',
        caja: 'Caja 9',
        productos: 0,
      });
      expect(repositorio.bloquearUbicaciones).toHaveBeenCalledWith(TX);
      expect(repositorio.crearUbicacion).toHaveBeenCalledWith(TX, {
        cuarto: 'Cuarto 1',
        caja: 'Caja 9',
      });
    });

    it('no crea una caja repetida en el mismo cuarto y responde 404 si el cuarto no existe', async function () {
      repositorio.buscarUbicacion.mockResolvedValue(crearUbicacion(2, 'Cuarto 1', 'Caja 2'));

      await expect(servicio.crearUbicacion({ cuartoId: 1, caja: 'caja 2' })).rejects.toThrow(
        new ConflictException('Ya existe la caja "Caja 2" en el cuarto "Cuarto 1"'),
      );

      repositorio.buscarCuarto.mockResolvedValue(null);
      await expect(servicio.crearUbicacion({ cuartoId: 99, caja: 'Caja 1' })).rejects.toThrow(
        new NotFoundException(MENSAJE_CUARTO_INEXISTENTE),
      );
      expect(repositorio.crearUbicacion).not.toHaveBeenCalled();
    });

    it('edita el nombre de la caja y la mueve de cuarto', async function () {
      repositorio.buscarUbicacionPorId.mockResolvedValue(crearUbicacion(2, 'Cuarto 2', 'Caja 2'));
      repositorio.buscarUbicacion.mockResolvedValue(null);
      repositorio.buscarUbicacionConProductos.mockResolvedValue(
        crearUbicacion(2, 'Cuarto 1', 'Caja 20', 4),
      );

      expect(await servicio.editarUbicacion(2, { cuartoId: 1, caja: 'Caja 20' })).toEqual({
        id: 2,
        cuarto: 'Cuarto 1',
        caja: 'Caja 20',
        productos: 4,
      });
      expect(repositorio.actualizarUbicacion).toHaveBeenCalledWith(TX, 2, {
        cuarto: 'Cuarto 1',
        caja: 'Caja 20',
      });
    });

    it('editar sin cambios no escribe y la misma ubicación no cuenta como repetida', async function () {
      repositorio.buscarUbicacionPorId.mockResolvedValue(crearUbicacion(2, 'Cuarto 1', 'Caja 2'));
      repositorio.buscarUbicacion.mockResolvedValue(crearUbicacion(2, 'Cuarto 1', 'Caja 2'));
      repositorio.buscarUbicacionConProductos.mockResolvedValue(
        crearUbicacion(2, 'Cuarto 1', 'Caja 2'),
      );

      await servicio.editarUbicacion(2, { cuartoId: 1, caja: 'Caja 2' });

      expect(repositorio.actualizarUbicacion).not.toHaveBeenCalled();
    });

    it('editar hacia una caja que ya existe responde 409 y una ubicación inexistente 404', async function () {
      repositorio.buscarUbicacionPorId.mockResolvedValue(crearUbicacion(3, 'Cuarto 1', 'Caja 3'));
      repositorio.buscarUbicacion.mockResolvedValue(crearUbicacion(2, 'Cuarto 1', 'Caja 2'));

      await expect(servicio.editarUbicacion(3, { cuartoId: 1, caja: 'CAJA 2' })).rejects.toThrow(
        new ConflictException('Ya existe la caja "Caja 2" en el cuarto "Cuarto 1"'),
      );

      repositorio.buscarUbicacionPorId.mockResolvedValue(null);
      await expect(servicio.editarUbicacion(99, { cuartoId: 1, caja: 'Caja 1' })).rejects.toThrow(
        new NotFoundException(MENSAJE_UBICACION_INEXISTENTE),
      );
      expect(repositorio.actualizarUbicacion).not.toHaveBeenCalled();
    });
  });
});
