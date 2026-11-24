import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ALMACENAMIENTO_ARCHIVOS } from '../comun/almacenamiento/almacenamiento-archivos';
import { ProcesadorImagenes } from '../comun/imagenes/procesador-imagenes';
import type { ProductoFoto } from '../generated/prisma/client';
import { FotosProductoService } from './fotos-producto.service';
import { InventarioRepository } from './inventario.repository';

const CONTENIDO = Buffer.from('imagen');

function crearFoto(id: number, cambios: Partial<ProductoFoto> = {}): ProductoFoto {
  return {
    id,
    empresaId: 1,
    productoId: 1,
    varianteId: null,
    url: `/api/archivos/productos/1/foto-${id}.webp`,
    urlMiniatura: `/api/archivos/productos/1/foto-${id}-miniatura.webp`,
    principal: false,
    creadoEn: new Date(),
    actualizadoEn: new Date(),
    ...cambios,
  };
}

describe('FotosProductoService', function () {
  let servicio: FotosProductoService;
  const repositorio = {
    buscarProductoParaFotos: jest.fn(),
    buscarFoto: jest.fn(),
    crearFoto: jest.fn(),
    marcarFotoPrincipal: jest.fn(),
    eliminarFoto: jest.fn(),
  };
  const procesador = { procesar: jest.fn() };
  const almacenamiento = {
    guardar: jest.fn<Promise<string>, [string, Buffer, string]>(),
    eliminar: jest.fn<Promise<void>, [string]>(),
    claveDesdeUrl: jest.fn<string, [string]>(),
  };

  function productoConFotos(cantidad: number) {
    return { id: 1, variantes: [{ id: 10 }, { id: 11 }], _count: { fotos: cantidad } };
  }

  beforeEach(async function () {
    [repositorio, procesador, almacenamiento].forEach(function (simulado) {
      Object.values(simulado).forEach(function (funcion) {
        funcion.mockReset();
      });
    });
    procesador.procesar.mockResolvedValue({
      imagen: Buffer.from('grande'),
      miniatura: Buffer.from('mini'),
    });
    almacenamiento.guardar.mockImplementation(function (clave: string) {
      return Promise.resolve(`/api/archivos/${clave}`);
    });
    almacenamiento.claveDesdeUrl.mockImplementation(function (url: string) {
      return url.replace('/api/archivos/', '');
    });
    repositorio.crearFoto.mockImplementation(function (datos: Partial<ProductoFoto>) {
      return Promise.resolve(crearFoto(50, datos));
    });
    const modulo = await Test.createTestingModule({
      providers: [
        FotosProductoService,
        { provide: InventarioRepository, useValue: repositorio },
        { provide: ProcesadorImagenes, useValue: procesador },
        { provide: ALMACENAMIENTO_ARCHIVOS, useValue: almacenamiento },
      ],
    }).compile();
    servicio = modulo.get(FotosProductoService);
  });

  describe('subirFoto', function () {
    it('la primera foto del producto queda como principal', async function () {
      repositorio.buscarProductoParaFotos.mockResolvedValue(productoConFotos(0));

      const foto = await servicio.subirFoto(1, CONTENIDO);

      expect(foto.principal).toBe(true);
      expect(almacenamiento.guardar).toHaveBeenCalledTimes(2);
      const [clave, , tipo] = almacenamiento.guardar.mock.calls[0];
      expect(clave).toMatch(/^productos\/1\/[0-9a-f-]{36}\.webp$/);
      expect(tipo).toBe('image/webp');
      expect(almacenamiento.guardar.mock.calls[1][0]).toBe(
        clave.replace('.webp', '-miniatura.webp'),
      );
    });

    it('las siguientes fotos no son principales y guardan la variante', async function () {
      repositorio.buscarProductoParaFotos.mockResolvedValue(productoConFotos(3));

      await servicio.subirFoto(1, CONTENIDO, 11);

      expect(repositorio.crearFoto).toHaveBeenCalledWith(
        expect.objectContaining({ principal: false, varianteId: 11 }),
      );
    });

    it('rechaza la foto número 11', async function () {
      repositorio.buscarProductoParaFotos.mockResolvedValue(productoConFotos(10));

      await expect(servicio.subirFoto(1, CONTENIDO)).rejects.toThrow(
        new BadRequestException('Un producto puede tener como máximo 10 fotos'),
      );
      expect(procesador.procesar).not.toHaveBeenCalled();
    });

    it('rechaza una variante de otro producto', async function () {
      repositorio.buscarProductoParaFotos.mockResolvedValue(productoConFotos(0));

      await expect(servicio.subirFoto(1, CONTENIDO, 99)).rejects.toThrow(
        new BadRequestException('La variante no pertenece al producto'),
      );
    });

    it('responde 404 si el producto no existe y 400 sin archivo', async function () {
      repositorio.buscarProductoParaFotos.mockResolvedValue(null);

      await expect(servicio.subirFoto(1, CONTENIDO)).rejects.toBeInstanceOf(NotFoundException);
      await expect(servicio.subirFoto(1, undefined)).rejects.toThrow(
        new BadRequestException('Debes adjuntar una foto en el campo "foto"'),
      );
    });

    it('elimina los archivos guardados si falla la base de datos', async function () {
      repositorio.buscarProductoParaFotos.mockResolvedValue(productoConFotos(0));
      const fallo = new Error('base caída');
      repositorio.crearFoto.mockRejectedValue(fallo);

      await expect(servicio.subirFoto(1, CONTENIDO)).rejects.toBe(fallo);

      const guardadas = almacenamiento.guardar.mock.calls.map(function (llamada) {
        return llamada[0];
      });
      const eliminadas = almacenamiento.eliminar.mock.calls.map(function (llamada) {
        return llamada[0];
      });
      expect(eliminadas).toEqual(guardadas);
    });
  });

  describe('marcarPrincipal', function () {
    it('marca la foto del producto como principal', async function () {
      repositorio.buscarFoto.mockResolvedValue(crearFoto(7));
      repositorio.marcarFotoPrincipal.mockResolvedValue(crearFoto(7, { principal: true }));

      const foto = await servicio.marcarPrincipal(1, 7);

      expect(repositorio.marcarFotoPrincipal).toHaveBeenCalledWith(1, 7);
      expect(foto.principal).toBe(true);
    });

    it('responde 404 si la foto es de otro producto', async function () {
      repositorio.buscarFoto.mockResolvedValue(crearFoto(7, { productoId: 2 }));

      await expect(servicio.marcarPrincipal(1, 7)).rejects.toThrow(
        new NotFoundException('La foto no existe en este producto'),
      );
      expect(repositorio.marcarFotoPrincipal).not.toHaveBeenCalled();
    });
  });

  describe('eliminarFoto', function () {
    it('borra el registro, delega la promoción al repositorio y elimina los dos archivos', async function () {
      const principal = crearFoto(7, { principal: true });
      repositorio.buscarFoto.mockResolvedValue(principal);

      await servicio.eliminarFoto(1, 7);

      expect(repositorio.eliminarFoto).toHaveBeenCalledWith(principal);
      expect(almacenamiento.eliminar).toHaveBeenCalledWith('productos/1/foto-7.webp');
      expect(almacenamiento.eliminar).toHaveBeenCalledWith('productos/1/foto-7-miniatura.webp');
    });

    it('no toca los archivos si falla el borrado en la base', async function () {
      repositorio.buscarFoto.mockResolvedValue(crearFoto(7));
      repositorio.eliminarFoto.mockRejectedValue(new Error('base caída'));

      await expect(servicio.eliminarFoto(1, 7)).rejects.toThrow('base caída');
      expect(almacenamiento.eliminar).not.toHaveBeenCalled();
    });
  });
});
