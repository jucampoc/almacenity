import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { ErrorCategoriaConProductos } from '@almacenity/tipos';
import { Prisma } from '../generated/prisma/client';
import { InventarioRepository, type CategoriaContada } from './inventario.repository';
import {
  CategoriaConProductosException,
  InventarioService,
  MENSAJE_DESTINO_IGUAL,
  MENSAJE_DESTINO_INEXISTENTE,
  mensajeCategoriaConProductos,
} from './inventario.service';
import { MovimientosService } from './movimientos/movimientos.service';

const AHORA = new Date('2026-10-14T12:00:00.000Z');
const TX = { soy: 'transaccion' };

function categoria(id: number, nombre: string) {
  return { id, nombre, creadoEn: AHORA, actualizadoEn: AHORA };
}

function contada(
  id: number,
  nombre: string,
  productos = 0,
  productosActivos = 0,
): CategoriaContada {
  return { id, nombre, productos, productosActivos };
}

function errorUnico(indice: string) {
  return new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: '7.10.0',
    meta: {
      driverAdapterError: {
        name: 'DriverAdapterError',
        cause: {
          kind: 'UniqueConstraintViolation',
          constraint: { index: indice },
          table: 'categorias',
        },
      },
    },
  });
}

function errorLlaveForanea() {
  return new Prisma.PrismaClientKnownRequestError('Foreign key constraint violated', {
    code: 'P2003',
    clientVersion: '7.10.0',
  });
}

describe('InventarioService: categorías', function () {
  let servicio: InventarioService;
  const repositorio = {
    listarCategorias: jest.fn<Promise<CategoriaContada[]>, []>(),
    buscarCategoriaPorId: jest.fn(),
    buscarCategoriaPorNombre: jest.fn(),
    crearCategoria: jest.fn(),
    renombrarCategoria: jest.fn(),
    enTransaccion: jest.fn<Promise<unknown>, [(tx: unknown) => Promise<unknown>]>(),
    bloquearCategorias: jest.fn<Promise<number[]>, [unknown, number[]]>(),
    moverProductos: jest.fn<Promise<number>, [unknown, number, number]>(),
    contarProductosDeCategoria: jest.fn<Promise<number>, [number, unknown?]>(),
    eliminarCategoria: jest.fn<Promise<void>, [unknown, number]>(),
  };

  beforeEach(async function () {
    Object.values(repositorio).forEach(function (simulado) {
      simulado.mockReset();
    });
    repositorio.enTransaccion.mockImplementation(function (operacion) {
      return operacion(TX);
    });
    const modulo = await Test.createTestingModule({
      providers: [
        InventarioService,
        { provide: InventarioRepository, useValue: repositorio },
        { provide: MovimientosService, useValue: {} },
      ],
    }).compile();
    servicio = modulo.get(InventarioService);
  });

  it('lista con los conteos de la consulta y en orden natural', async function () {
    repositorio.listarCategorias.mockResolvedValue([
      contada(3, 'Hogar 10', 1, 1),
      contada(1, 'aseo', 4, 3),
      contada(2, 'Hogar 2', 0, 0),
    ]);

    expect(await servicio.listarCategorias()).toEqual([
      { id: 1, nombre: 'aseo', productos: 4, productosActivos: 3 },
      { id: 2, nombre: 'Hogar 2', productos: 0, productosActivos: 0 },
      { id: 3, nombre: 'Hogar 10', productos: 1, productosActivos: 1 },
    ]);
    expect(repositorio.listarCategorias).toHaveBeenCalledTimes(1);
  });

  describe('crear', function () {
    it('convierte el índice de mayúsculas en 409', async function () {
      repositorio.buscarCategoriaPorNombre.mockResolvedValue(null);
      repositorio.crearCategoria.mockRejectedValue(errorUnico('categorias_nombre_minusculas_key'));

      await expect(servicio.crearCategoria({ nombre: 'JARDÍN' })).rejects.toThrow(
        new ConflictException('La categoría ya existe'),
      );
    });
  });

  describe('renombrar', function () {
    it('el mismo nombre con otras mayúsculas responde la categoría sin cambios', async function () {
      repositorio.buscarCategoriaPorId.mockResolvedValue(categoria(1, 'Aseo'));

      expect(await servicio.renombrarCategoria(1, { nombre: '  ASEO ' })).toEqual({
        id: 1,
        nombre: 'Aseo',
      });
      expect(repositorio.renombrarCategoria).not.toHaveBeenCalled();
    });

    it('renombra con el nombre recortado', async function () {
      repositorio.buscarCategoriaPorId.mockResolvedValue(categoria(1, 'Aseo'));
      repositorio.buscarCategoriaPorNombre.mockResolvedValue(null);
      repositorio.renombrarCategoria.mockResolvedValue(categoria(1, 'Limpieza'));

      expect(await servicio.renombrarCategoria(1, { nombre: ' Limpieza ' })).toEqual({
        id: 1,
        nombre: 'Limpieza',
      });
      expect(repositorio.renombrarCategoria).toHaveBeenCalledWith(1, 'Limpieza');
    });

    it('un nombre de otra categoría, sin distinguir mayúsculas, responde 409', async function () {
      repositorio.buscarCategoriaPorId.mockResolvedValue(categoria(1, 'Aseo'));
      repositorio.buscarCategoriaPorNombre.mockResolvedValue(categoria(2, 'Hogar'));

      await expect(servicio.renombrarCategoria(1, { nombre: 'HOGAR' })).rejects.toThrow(
        new ConflictException('La categoría ya existe'),
      );
      expect(repositorio.renombrarCategoria).not.toHaveBeenCalled();
    });

    it('la carrera contra el índice único responde 409', async function () {
      repositorio.buscarCategoriaPorId.mockResolvedValue(categoria(1, 'Aseo'));
      repositorio.buscarCategoriaPorNombre.mockResolvedValue(null);
      repositorio.renombrarCategoria.mockRejectedValue(
        errorUnico('categorias_nombre_minusculas_key'),
      );

      await expect(servicio.renombrarCategoria(1, { nombre: 'Jardín' })).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('una categoría inexistente responde 404', async function () {
      repositorio.buscarCategoriaPorId.mockResolvedValue(null);

      await expect(servicio.renombrarCategoria(9, { nombre: 'X' })).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('mover productos', function () {
    it('el destino igual al origen responde 400 sin abrir la transacción', async function () {
      await expect(servicio.moverProductos(1, { categoriaDestinoId: 1 })).rejects.toThrow(
        new BadRequestException(MENSAJE_DESTINO_IGUAL),
      );
      expect(repositorio.enTransaccion).not.toHaveBeenCalled();
    });

    it('bloquea las dos categorías en orden y mueve todos los productos', async function () {
      repositorio.bloquearCategorias.mockResolvedValue([2, 5]);
      repositorio.moverProductos.mockResolvedValue(4);

      expect(await servicio.moverProductos(5, { categoriaDestinoId: 2 })).toEqual({ movidos: 4 });
      expect(repositorio.bloquearCategorias).toHaveBeenCalledWith(TX, [2, 5]);
      expect(repositorio.moverProductos).toHaveBeenCalledWith(TX, 5, 2);
    });

    it('un destino inexistente responde 400', async function () {
      repositorio.bloquearCategorias.mockResolvedValue([5]);

      await expect(servicio.moverProductos(5, { categoriaDestinoId: 99 })).rejects.toThrow(
        new BadRequestException(MENSAJE_DESTINO_INEXISTENTE),
      );
      expect(repositorio.moverProductos).not.toHaveBeenCalled();
    });

    it('un origen inexistente responde 404', async function () {
      repositorio.bloquearCategorias.mockResolvedValue([2]);

      await expect(servicio.moverProductos(99, { categoriaDestinoId: 2 })).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('eliminar', function () {
    it('sin productos elimina la categoría', async function () {
      repositorio.bloquearCategorias.mockResolvedValue([3]);
      repositorio.contarProductosDeCategoria.mockResolvedValue(0);

      await servicio.eliminarCategoria(3);

      expect(repositorio.eliminarCategoria).toHaveBeenCalledWith(TX, 3);
    });

    it('con productos responde 409 con el conteo y no elimina', async function () {
      repositorio.bloquearCategorias.mockResolvedValue([1]);
      repositorio.contarProductosDeCategoria.mockResolvedValue(4);

      const error = await servicio.eliminarCategoria(1).catch(function (motivo: unknown) {
        return motivo;
      });

      expect(error).toBeInstanceOf(CategoriaConProductosException);
      expect(
        (error as CategoriaConProductosException).getResponse() as ErrorCategoriaConProductos,
      ).toEqual({
        statusCode: 409,
        message: 'La categoría tiene 4 productos. Muévelos a otra categoría antes de eliminarla.',
        error: 'Conflict',
        productos: 4,
      });
      expect(repositorio.eliminarCategoria).not.toHaveBeenCalled();
    });

    it('si se crea un producto mientras se elimina, la llave foránea se convierte en el mismo 409', async function () {
      repositorio.bloquearCategorias.mockResolvedValue([3]);
      repositorio.contarProductosDeCategoria.mockResolvedValueOnce(0).mockResolvedValueOnce(1);
      repositorio.eliminarCategoria.mockRejectedValue(errorLlaveForanea());

      const error = await servicio.eliminarCategoria(3).catch(function (motivo: unknown) {
        return motivo;
      });

      expect(error).toBeInstanceOf(CategoriaConProductosException);
      expect((error as CategoriaConProductosException).productos).toBe(1);
      expect((error as CategoriaConProductosException).message).toBe(
        'La categoría tiene 1 producto. Muévelos a otra categoría antes de eliminarla.',
      );
    });

    it('una categoría inexistente responde 404', async function () {
      repositorio.bloquearCategorias.mockResolvedValue([]);

      await expect(servicio.eliminarCategoria(9)).rejects.toBeInstanceOf(NotFoundException);
      expect(repositorio.contarProductosDeCategoria).not.toHaveBeenCalled();
    });

    it('el mensaje usa singular y plural', function () {
      expect(mensajeCategoriaConProductos(1)).toContain('1 producto.');
      expect(mensajeCategoriaConProductos(2)).toContain('2 productos.');
    });
  });
});
