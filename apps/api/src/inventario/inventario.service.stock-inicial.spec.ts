import { ForbiddenException } from '@nestjs/common';
import { PERMISOS_ROL_PREDETERMINADO, type SolicitudCrearProducto } from '@almacenity/tipos';
import { Prisma } from '../generated/prisma/client';
import type { InventarioRepository, ProductoConRelaciones } from './inventario.repository';
import {
  InventarioService,
  MENSAJE_SIN_PERMISO_STOCK_INICIAL,
  MOTIVO_STOCK_INICIAL,
} from './inventario.service';
import type { Transaccion } from './movimientos/movimientos.repository';
import type { LineaMovimiento, MovimientosService } from './movimientos/movimientos.service';

const TX = { soy: 'tx' } as unknown as Transaccion;
const AHORA = new Date('2026-11-20T15:00:00.000Z');
const CATEGORIA = { id: 1, empresaId: 1, nombre: 'Hogar', creadoEn: AHORA, actualizadoEn: AHORA };

function variante(id: number, nombre: string, stockActual = 0) {
  return {
    id,
    empresaId: 1,
    productoId: 1,
    nombre,
    codigo: null,
    stockActual,
    stockReservado: 0,
    stockMinimo: 0,
    costoPromedio: new Prisma.Decimal('1500'),
    activo: true,
    creadoEn: AHORA,
    actualizadoEn: AHORA,
  };
}

function producto(variantes: ReturnType<typeof variante>[]): ProductoConRelaciones {
  return {
    id: 1,
    empresaId: 1,
    codigo: 'P-100',
    nombre: 'Producto',
    descripcion: null,
    categoriaId: 1,
    ubicacionId: null,
    manejaVariantes: variantes.length > 1,
    activo: true,
    descuentoPorcentaje: null,
    precioMayorista: null,
    creadoEn: AHORA,
    actualizadoEn: AHORA,
    categoria: CATEGORIA,
    ubicacion: null,
    variantes,
    fotos: [],
    precios: [],
  };
}

const SIMPLE: SolicitudCrearProducto = {
  codigo: 'p-100',
  nombre: 'Producto',
  categoriaId: 1,
  precio: 9900,
  manejaVariantes: false,
  variantes: [{ costo: 1500, stockMinimo: 2, stockInicial: 12 }],
};

const CON_VARIANTES: SolicitudCrearProducto = {
  ...SIMPLE,
  manejaVariantes: true,
  variantes: [
    { nombre: 'Rojo', costo: 1000, stockMinimo: 1, stockInicial: 3 },
    { nombre: 'Azul', costo: 1200, stockMinimo: 1, stockInicial: 0 },
    { nombre: 'Verde', costo: 1300.5, stockMinimo: 1, stockInicial: 7 },
  ],
};

describe('InventarioService: stock inicial al crear productos', function () {
  const orden: string[] = [];
  const repositorio = {
    buscarCategoriaPorId: jest.fn(),
    buscarProductoPorCodigo: jest.fn(),
    buscarVariantesPorCodigos: jest.fn(),
    crearProducto: jest.fn(),
    buscarProductoPorId: jest.fn(),
    enTransaccion: jest.fn(),
  };
  const movimientos = {
    aplicarMovimientos: jest.fn<Promise<unknown[]>, [Transaccion, LineaMovimiento[], object]>(),
  };
  let servicio: InventarioService;

  beforeEach(function () {
    orden.length = 0;
    for (const simulado of [...Object.values(repositorio), movimientos.aplicarMovimientos]) {
      simulado.mockReset();
    }
    repositorio.buscarCategoriaPorId.mockResolvedValue(CATEGORIA);
    repositorio.buscarProductoPorCodigo.mockResolvedValue(null);
    repositorio.buscarVariantesPorCodigos.mockResolvedValue([]);
    repositorio.enTransaccion.mockImplementation(async function (
      operacion: (tx: Transaccion) => Promise<unknown>,
    ) {
      orden.push('inicio');
      const resultado = await operacion(TX);
      orden.push('confirmar');
      return resultado;
    });
    repositorio.crearProducto.mockImplementation(function () {
      orden.push('producto');
      return Promise.resolve(producto([variante(10, 'Única')]));
    });
    movimientos.aplicarMovimientos.mockImplementation(function () {
      orden.push('movimientos');
      return Promise.resolve([]);
    });
    repositorio.buscarProductoPorId.mockResolvedValue(producto([variante(10, 'Única', 12)]));
    servicio = new InventarioService(
      repositorio as unknown as InventarioRepository,
      movimientos as unknown as MovimientosService,
    );
  });

  it('sin variantes registra una entrada con el costo y el usuario, dentro de la transacción', async function () {
    const resultado = await servicio.crearProducto(
      SIMPLE,
      2,
      PERMISOS_ROL_PREDETERMINADO.encargada,
    );

    expect(repositorio.crearProducto).toHaveBeenCalledWith(
      expect.objectContaining({
        variantes: [{ nombre: 'Única', codigo: null, costo: 1500, stockMinimo: 2 }],
      }),
      expect.any(Date),
      TX,
    );
    expect(movimientos.aplicarMovimientos).toHaveBeenCalledWith(
      TX,
      [
        {
          varianteId: 10,
          tipo: 'entrada',
          cantidad: 12,
          costoUnitario: 1500,
          motivo: MOTIVO_STOCK_INICIAL,
        },
      ],
      { usuarioId: 2, origen: 'persona' },
    );
    expect(orden).toEqual(['inicio', 'producto', 'movimientos', 'confirmar']);
    expect(repositorio.buscarProductoPorId).toHaveBeenCalledWith(1, expect.any(Date), TX);
    expect(resultado.stockDisponibleTotal).toBe(12);
  });

  it('con variantes registra una entrada por cada variante con stock y omite las que empiezan en 0', async function () {
    repositorio.crearProducto.mockResolvedValue(
      producto([variante(21, 'Rojo'), variante(22, 'Azul'), variante(23, 'Verde')]),
    );

    await servicio.crearProducto(CON_VARIANTES, 2, PERMISOS_ROL_PREDETERMINADO.encargada);

    expect(movimientos.aplicarMovimientos).toHaveBeenCalledTimes(1);
    expect(movimientos.aplicarMovimientos.mock.calls[0][1]).toEqual([
      expect.objectContaining({ varianteId: 21, cantidad: 3, costoUnitario: 1000 }),
      expect.objectContaining({ varianteId: 23, cantidad: 7, costoUnitario: 1300.5 }),
    ]);
  });

  it.each([
    ['en 0', 0],
    ['sin indicar', undefined],
  ])('con stock inicial %s no crea movimientos', async function (_caso, stockInicial) {
    await servicio.crearProducto(
      { ...SIMPLE, variantes: [{ costo: 1500, stockMinimo: 2, stockInicial }] },
      2,
      PERMISOS_ROL_PREDETERMINADO.dueno,
    );

    expect(movimientos.aplicarMovimientos).not.toHaveBeenCalled();
    expect(repositorio.buscarProductoPorId).not.toHaveBeenCalled();
    expect(orden).toEqual(['inicio', 'producto', 'confirmar']);
  });

  it('sin permiso para registrar entradas no crea nada si se pide stock inicial', async function () {
    await expect(
      servicio.crearProducto(SIMPLE, 1, PERMISOS_ROL_PREDETERMINADO.dueno),
    ).rejects.toThrow(new ForbiddenException(MENSAJE_SIN_PERMISO_STOCK_INICIAL));
    expect(repositorio.enTransaccion).not.toHaveBeenCalled();
    expect(repositorio.crearProducto).not.toHaveBeenCalled();
  });

  it('si una entrada falla, el error sale de la transacción sin confirmarla', async function () {
    movimientos.aplicarMovimientos.mockRejectedValue(new Error('falló la entrada'));

    await expect(
      servicio.crearProducto(SIMPLE, 2, PERMISOS_ROL_PREDETERMINADO.encargada),
    ).rejects.toThrow('falló la entrada');
    expect(orden).toEqual(['inicio', 'producto']);
  });
});
