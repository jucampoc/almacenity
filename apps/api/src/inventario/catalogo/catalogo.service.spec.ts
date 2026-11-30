import { NotFoundException } from '@nestjs/common';
import { AlmacenamientoLocal } from '../../comun/almacenamiento/almacenamiento-local';
import { FotosPublicas } from '../../comun/almacenamiento/fotos-publicas';
import { Prisma } from '../../generated/prisma/client';
import type { CatalogoRepository } from './catalogo.repository';
import {
  CatalogoService,
  compararCatalogo,
  disponibleDe,
  disponibleTotal,
} from './catalogo.service';

const EMPRESA = 7;
const UUID = '0b8f4f1c-1c2d-4e5f-8a9b-0c1d2e3f4a5b';

function archivo(empresaId: number | null, productoId: number, sufijo = ''): string {
  const prefijo = empresaId === null ? '' : `empresas/${empresaId}/`;
  return `/api/archivos/${prefijo}productos/${productoId}/${UUID}${sufijo}.webp`;
}

const AHORA = new Date('2026-10-08T15:00:00.000Z');

function variante(id: number, stockActual: number, stockReservado = 0, nombre = 'Única') {
  return { id, nombre, codigo: null, stockActual, stockReservado };
}

function productoPagina(id: number, nombre: string, variantes = [variante(id, 10)]) {
  return {
    id,
    codigo: `P-${String(id).padStart(3, '0')}`,
    nombre,
    descripcion: null,
    categoriaId: 1,
    ubicacionId: 1,
    manejaVariantes: false,
    activo: true,
    descuentoPorcentaje: null as Prisma.Decimal | null,
    creadoEn: AHORA,
    actualizadoEn: AHORA,
    categoria: { id: 1, nombre: 'Aseo', creadoEn: AHORA, actualizadoEn: AHORA },
    variantes,
    fotos: [],
    precios: [
      {
        id,
        productoId: id,
        precio: new Prisma.Decimal('9900.00'),
        vigenteDesde: new Date('2026-10-01T05:00:00.000Z'),
        usuarioId: 2,
        origen: 'persona' as const,
        creadoEn: AHORA,
        actualizadoEn: AHORA,
      },
    ],
  };
}

function candidato(
  id: number,
  nombre: string,
  variantes: { stockActual: number; stockReservado: number }[],
) {
  return { id, nombre, variantes };
}

describe('cálculos del catálogo', function () {
  it('disponible es actual menos reservado y nunca negativo', function () {
    expect(disponibleDe({ stockActual: 10, stockReservado: 3 })).toBe(7);
    expect(disponibleDe({ stockActual: 2, stockReservado: 5 })).toBe(0);
    expect(
      disponibleTotal([
        { stockActual: 10, stockReservado: 3 },
        { stockActual: 2, stockReservado: 5 },
        { stockActual: 4, stockReservado: 0 },
      ]),
    ).toBe(11);
  });

  it('ordena primero los disponibles y luego los agotados, cada grupo en orden natural', function () {
    const ordenados = [
      { nombre: 'Vaso 10', disponible: 0 },
      { nombre: 'Vaso 2', disponible: 5 },
      { nombre: 'escoba', disponible: 1 },
      { nombre: 'Vaso 10', disponible: 3 },
      { nombre: 'Balde', disponible: 0 },
    ].sort(compararCatalogo);

    expect(
      ordenados.map(function (item) {
        return `${item.nombre}:${item.disponible}`;
      }),
    ).toEqual(['escoba:1', 'Vaso 2:5', 'Vaso 10:3', 'Balde:0', 'Vaso 10:0']);
  });
});

describe('CatalogoService', function () {
  const repositorio = {
    listarCategoriasVisibles: jest.fn(),
    listarCandidatos: jest.fn(),
    buscarPagina: jest.fn(),
    buscarDetalle: jest.fn(),
    buscarVariantesVisibles: jest.fn(),
  };
  const servicio = new CatalogoService(
    repositorio as unknown as CatalogoRepository,
    new FotosPublicas(new AlmacenamientoLocal('/directorio-no-usado')),
  );

  beforeEach(function () {
    jest.useFakeTimers({ now: AHORA });
    Object.values(repositorio).forEach(function (simulado) {
      simulado.mockReset();
    });
    repositorio.buscarPagina.mockImplementation(function (_empresaId: number, ids: number[]) {
      return Promise.resolve(
        ids.map(function (id) {
          return productoPagina(id, `Producto ${id}`);
        }),
      );
    });
  });

  afterEach(function () {
    jest.useRealTimers();
  });

  it('pagina en el orden calculado y devuelve total y totalPaginas', async function () {
    repositorio.listarCandidatos.mockResolvedValue([
      candidato(1, 'Olla', [{ stockActual: 0, stockReservado: 0 }]),
      candidato(2, 'Balde', [{ stockActual: 3, stockReservado: 0 }]),
      candidato(3, 'Cubiertos', [{ stockActual: 5, stockReservado: 5 }]),
      candidato(4, 'Escoba', [{ stockActual: 1, stockReservado: 0 }]),
      candidato(5, 'Toalla', [{ stockActual: 2, stockReservado: 0 }]),
    ]);

    const primera = await servicio.listarProductos(EMPRESA, { porPagina: 2 });
    const tercera = await servicio.listarProductos(EMPRESA, { porPagina: 2, pagina: 3 });

    expect(primera).toMatchObject({ total: 5, pagina: 1, porPagina: 2, totalPaginas: 3 });
    expect(
      primera.productos.map(function (producto) {
        return producto.id;
      }),
    ).toEqual([2, 4]);
    expect(repositorio.buscarPagina).toHaveBeenCalledWith(EMPRESA, [2, 4], AHORA);
    expect(
      tercera.productos.map(function (producto) {
        return producto.id;
      }),
    ).toEqual([1]);
  });

  it('soloDisponibles excluye los agotados del total', async function () {
    repositorio.listarCandidatos.mockResolvedValue([
      candidato(1, 'Olla', [{ stockActual: 0, stockReservado: 0 }]),
      candidato(2, 'Balde', [{ stockActual: 3, stockReservado: 3 }]),
      candidato(3, 'Escoba', [{ stockActual: 1, stockReservado: 0 }]),
    ]);

    const resultado = await servicio.listarProductos(EMPRESA, { soloDisponibles: true });

    expect(resultado.total).toBe(1);
    expect(resultado.totalPaginas).toBe(1);
    expect(
      resultado.productos.map(function (producto) {
        return producto.id;
      }),
    ).toEqual([3]);
  });

  it('usa 24 por página por defecto, pasa los filtros y no consulta la página si está vacía', async function () {
    repositorio.listarCandidatos.mockResolvedValue([]);

    const resultado = await servicio.listarProductos(EMPRESA, { busqueda: 'toa', categoriaId: 3 });

    expect(repositorio.listarCandidatos).toHaveBeenCalledWith(
      EMPRESA,
      { busqueda: 'toa', categoriaId: 3 },
      AHORA,
    );
    expect(resultado).toEqual({
      productos: [],
      total: 0,
      pagina: 1,
      porPagina: 24,
      totalPaginas: 0,
    });
    expect(repositorio.buscarPagina).not.toHaveBeenCalled();
  });

  describe('descuentos', function () {
    function conDescuento(valor: string | null) {
      return {
        ...productoPagina(5, 'Balde', [variante(5, 3), variante(6, 2, 0, 'Rojo')]),
        descuentoPorcentaje: valor === null ? null : new Prisma.Decimal(valor),
      };
    }

    it('el precio es el final y trae el normal y el porcentaje', async function () {
      repositorio.listarCandidatos.mockResolvedValue([candidato(5, 'Balde', [])]);
      repositorio.buscarPagina.mockResolvedValue([conDescuento('12.5')]);

      const [balde] = (await servicio.listarProductos(EMPRESA, {})).productos;

      expect(balde).toMatchObject({
        precio: 8662.5,
        precioNormal: 9900,
        descuentoPorcentaje: 12.5,
      });
    });

    it('0 % se publica como sin descuento', async function () {
      repositorio.listarCandidatos.mockResolvedValue([candidato(5, 'Balde', [])]);
      repositorio.buscarPagina.mockResolvedValue([conDescuento('0')]);

      const [balde] = (await servicio.listarProductos(EMPRESA, {})).productos;

      expect(balde).toMatchObject({ precio: 9900, precioNormal: 9900, descuentoPorcentaje: null });
    });

    it('el detalle usa el mismo precio final', async function () {
      repositorio.buscarDetalle.mockResolvedValue({ ...conDescuento('15'), descripcion: null });

      await expect(servicio.obtenerProducto(EMPRESA, 5)).resolves.toMatchObject({
        precio: 8415,
        precioNormal: 9900,
        descuentoPorcentaje: 15,
      });
    });
  });

  it('calcula precio vigente, disponible y agotado de cada producto', async function () {
    repositorio.listarCandidatos.mockResolvedValue([
      candidato(7, 'Toalla', [{ stockActual: 5, stockReservado: 5 }]),
    ]);
    repositorio.buscarPagina.mockResolvedValue([
      productoPagina(7, 'Toalla', [variante(7, 5, 5), variante(8, 0, 0)]),
    ]);

    const [toalla] = (await servicio.listarProductos(EMPRESA, {})).productos;

    expect(toalla).toEqual({
      id: 7,
      codigo: 'P-007',
      nombre: 'Toalla',
      categoria: { id: 1, nombre: 'Aseo' },
      precio: 9900,
      precioNormal: 9900,
      descuentoPorcentaje: null,
      fotoPrincipal: null,
      disponible: 0,
      agotado: true,
      varianteId: 7,
    });
  });

  it('el detalle oculta el nombre "Única" y lista solo lo público', async function () {
    repositorio.buscarDetalle.mockResolvedValue({
      ...productoPagina(1, 'Escoba', [variante(1, 40, 2)]),
      descripcion: 'De cerdas suaves',
      fotos: [{ url: '/a.webp', urlMiniatura: '/a-m.webp', varianteId: null, principal: true }],
    });

    const detalle = await servicio.obtenerProducto(EMPRESA, 1);

    expect(detalle).toEqual({
      id: 1,
      codigo: 'P-001',
      nombre: 'Escoba',
      categoria: { id: 1, nombre: 'Aseo' },
      precio: 9900,
      precioNormal: 9900,
      descuentoPorcentaje: null,
      fotoPrincipal: { url: '/a.webp', urlMiniatura: '/a-m.webp' },
      disponible: 38,
      agotado: false,
      varianteId: 1,
      descripcion: 'De cerdas suaves',
      fotos: [{ url: '/a.webp', urlMiniatura: '/a-m.webp', varianteId: null }],
      variantes: [{ id: 1, nombre: null, codigo: null, disponible: 38 }],
    });
  });

  it('el detalle solo entrega fotos de la empresa y del producto, y URLs externas', async function () {
    const propia = { url: archivo(EMPRESA, 1), urlMiniatura: archivo(EMPRESA, 1, '-miniatura') };
    repositorio.buscarDetalle.mockResolvedValue({
      ...productoPagina(1, 'Escoba', [variante(1, 40, 2)]),
      descripcion: null,
      fotos: [
        {
          url: archivo(8, 1),
          urlMiniatura: archivo(8, 1, '-miniatura'),
          varianteId: null,
          principal: true,
        },
        { ...propia, varianteId: null, principal: false },
        {
          url: archivo(EMPRESA, 2),
          urlMiniatura: archivo(EMPRESA, 2),
          varianteId: null,
          principal: false,
        },
        {
          url: archivo(null, 1),
          urlMiniatura: archivo(null, 1),
          varianteId: null,
          principal: false,
        },
        { url: propia.url, urlMiniatura: archivo(8, 1), varianteId: null, principal: false },
        {
          url: '/api/archivos/empresas/7/productos/1/..%2F..%2F8%2Fx.webp',
          urlMiniatura: propia.urlMiniatura,
          varianteId: null,
          principal: false,
        },
        {
          url: '/demo/escoba.webp',
          urlMiniatura: '/demo/escoba-m.webp',
          varianteId: null,
          principal: false,
        },
      ],
    });

    const detalle = await servicio.obtenerProducto(EMPRESA, 1);

    expect(detalle.fotos).toEqual([
      { ...propia, varianteId: null },
      { url: '/demo/escoba.webp', urlMiniatura: '/demo/escoba-m.webp', varianteId: null },
    ]);
    expect(detalle.fotoPrincipal).toBeNull();
  });

  it('la empresa inicial conserva sus URLs antiguas durante la transición', async function () {
    repositorio.buscarDetalle.mockResolvedValue({
      ...productoPagina(1, 'Escoba', [variante(1, 40, 2)]),
      descripcion: null,
      fotos: [
        {
          url: archivo(null, 1),
          urlMiniatura: archivo(null, 1, '-miniatura'),
          varianteId: null,
          principal: true,
        },
      ],
    });

    const detalle = await servicio.obtenerProducto(1, 1);

    expect(detalle.fotoPrincipal).toEqual({
      url: archivo(null, 1),
      urlMiniatura: archivo(null, 1, '-miniatura'),
    });
  });

  it('el listado y el carrito descartan la foto principal de otra empresa', async function () {
    repositorio.listarCandidatos.mockResolvedValue([
      { id: 3, nombre: 'Balde', variantes: [variante(3, 5)] },
    ]);
    repositorio.buscarPagina.mockResolvedValue([
      {
        ...productoPagina(3, 'Balde'),
        fotos: [{ url: archivo(8, 3), urlMiniatura: archivo(8, 3, '-miniatura') }],
      },
    ]);
    repositorio.buscarVariantesVisibles.mockResolvedValue([
      {
        ...variante(3, 5),
        producto: {
          id: 3,
          codigo: 'P-003',
          nombre: 'Balde',
          manejaVariantes: false,
          descuentoPorcentaje: null,
          fotos: [{ urlMiniatura: archivo(8, 3, '-miniatura') }],
          precios: productoPagina(3, 'x').precios,
        },
      },
    ]);

    const pagina = await servicio.listarProductos(EMPRESA, {});
    const [carrito] = await servicio.listarVariantes(EMPRESA, [3]);

    expect(pagina.productos[0].fotoPrincipal).toBeNull();
    expect(carrito.fotoMiniatura).toBeNull();
  });

  it('el detalle de un producto con variantes conserva sus nombres', async function () {
    repositorio.buscarDetalle.mockResolvedValue({
      ...productoPagina(7, 'Toalla', [variante(7, 25, 0, 'Blanca'), variante(8, 2, 3, 'Azul')]),
      manejaVariantes: true,
    });

    const detalle = await servicio.obtenerProducto(EMPRESA, 7);

    expect(detalle.variantes).toEqual([
      { id: 7, nombre: 'Blanca', codigo: null, disponible: 25 },
      { id: 8, nombre: 'Azul', codigo: null, disponible: 0 },
    ]);
    expect(detalle).toMatchObject({
      disponible: 25,
      agotado: false,
      fotoPrincipal: null,
      varianteId: null,
    });
  });

  it('el detalle responde 404 si el producto no es visible', async function () {
    repositorio.buscarDetalle.mockResolvedValue(null);

    await expect(servicio.obtenerProducto(EMPRESA, 99)).rejects.toThrow(
      new NotFoundException('El producto no existe'),
    );
    expect(repositorio.buscarDetalle).toHaveBeenCalledWith(EMPRESA, 99, AHORA);
  });

  it('las categorías salen en orden natural sin campos internos', async function () {
    repositorio.listarCategoriasVisibles.mockResolvedValue([
      { id: 2, nombre: 'Cocina 10', creadoEn: AHORA, actualizadoEn: AHORA },
      { id: 1, nombre: 'cocina 2', creadoEn: AHORA, actualizadoEn: AHORA },
    ]);

    expect(await servicio.listarCategorias(EMPRESA)).toEqual([
      { id: 1, nombre: 'cocina 2' },
      { id: 2, nombre: 'Cocina 10' },
    ]);
  });

  describe('listarVariantes', function () {
    function varianteVisible(
      id: number,
      nombre: string,
      manejaVariantes: boolean,
      stockReservado = 0,
    ) {
      return {
        id,
        nombre,
        codigo: manejaVariantes ? `TOA-${id}` : null,
        stockActual: 10,
        stockReservado,
        producto: {
          id: manejaVariantes ? 7 : 1,
          codigo: manejaVariantes ? 'P-007' : 'P-001',
          nombre: manejaVariantes ? 'Toalla de baño' : 'Escoba plástica',
          manejaVariantes,
          descuentoPorcentaje: null,
          fotos: manejaVariantes ? [{ urlMiniatura: '/t-m.webp' }] : [],
          precios: productoPagina(1, 'x').precios,
        },
      };
    }

    it('todas las variantes de un producto con descuento comparten el precio final', async function () {
      const conDescuento = function (id: number, nombre: string) {
        const base = varianteVisible(id, nombre, true);
        return {
          ...base,
          producto: { ...base.producto, descuentoPorcentaje: new Prisma.Decimal('33.33') },
        };
      };
      repositorio.buscarVariantesVisibles.mockResolvedValue([
        conDescuento(7, 'Blanca'),
        conDescuento(8, 'Azul'),
      ]);

      const variantes = await servicio.listarVariantes(EMPRESA, [7, 8]);

      for (const fila of variantes) {
        expect(fila).toMatchObject({
          precio: 6600.33,
          precioNormal: 9900,
          descuentoPorcentaje: 33.33,
        });
      }
    });

    it('devuelve las visibles en el orden pedido, sin repetir y sin las que faltan', async function () {
      repositorio.buscarVariantesVisibles.mockResolvedValue([
        varianteVisible(1, 'Única', false),
        varianteVisible(8, 'Azul', true, 12),
      ]);

      const variantes = await servicio.listarVariantes(EMPRESA, [8, 99, 1, 8]);

      expect(repositorio.buscarVariantesVisibles).toHaveBeenCalledWith(EMPRESA, [8, 99, 1], AHORA);
      expect(variantes).toEqual([
        {
          varianteId: 8,
          productoId: 7,
          codigo: 'P-007',
          nombre: 'Toalla de baño',
          variante: 'Azul',
          codigoVariante: 'TOA-8',
          precio: 9900,
          precioNormal: 9900,
          descuentoPorcentaje: null,
          disponible: 0,
          fotoMiniatura: '/t-m.webp',
        },
        {
          varianteId: 1,
          productoId: 1,
          codigo: 'P-001',
          nombre: 'Escoba plástica',
          variante: null,
          codigoVariante: null,
          precio: 9900,
          precioNormal: 9900,
          descuentoPorcentaje: null,
          disponible: 10,
          fotoMiniatura: null,
        },
      ]);
    });
  });
});
