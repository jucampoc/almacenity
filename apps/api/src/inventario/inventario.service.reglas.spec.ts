import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PERMISOS_ROL_PREDETERMINADO, type SolicitudCrearProducto } from '@almacenity/tipos';
import { Prisma } from '../generated/prisma/client';
import { InventarioRepository, type ProductoConRelaciones } from './inventario.repository';
import { calcularPrecioVigente, InventarioService } from './inventario.service';
import type { Transaccion } from './movimientos/movimientos.repository';
import { MovimientosService } from './movimientos/movimientos.service';

const TX_REGLAS = { soy: 'tx' } as unknown as Transaccion;

const AHORA = new Date('2026-10-06T12:00:00.000Z');
const CATEGORIA = { id: 1, empresaId: 1, nombre: 'Hogar', creadoEn: AHORA, actualizadoEn: AHORA };

function crearVariante(id: number, cambios: Record<string, unknown> = {}) {
  return {
    id,
    empresaId: 1,
    productoId: 1,
    nombre: 'Única',
    codigo: null,
    stockActual: 10,
    stockReservado: 0,
    stockMinimo: 2,
    costoPromedio: new Prisma.Decimal('1500.50'),
    activo: true,
    creadoEn: AHORA,
    actualizadoEn: AHORA,
    ...cambios,
  };
}

function crearProducto(cambios: Partial<ProductoConRelaciones> = {}): ProductoConRelaciones {
  return {
    id: 1,
    empresaId: 1,
    codigo: 'P-100',
    nombre: 'Producto',
    descripcion: null,
    categoriaId: 1,
    ubicacionId: null,
    manejaVariantes: false,
    activo: true,
    descuentoPorcentaje: null,
    precioMayorista: null,
    creadoEn: AHORA,
    actualizadoEn: AHORA,
    categoria: CATEGORIA,
    ubicacion: null,
    variantes: [crearVariante(1)],
    fotos: [],
    precios: [
      {
        id: 1,
        empresaId: 1,
        productoId: 1,
        precio: new Prisma.Decimal('9900.00'),
        vigenteDesde: AHORA,
        usuarioId: 2,
        origen: 'persona',
        creadoEn: AHORA,
        actualizadoEn: AHORA,
      },
    ],
    ...cambios,
  };
}

function crearErrorUnico(tabla: string, indice: string) {
  return new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: '7.10.0',
    meta: {
      driverAdapterError: {
        name: 'DriverAdapterError',
        cause: {
          kind: 'UniqueConstraintViolation',
          constraint: { index: indice },
          table: tabla,
        },
      },
    },
  });
}

const SOLICITUD_SIMPLE: SolicitudCrearProducto = {
  codigo: 'p-100',
  nombre: 'Producto',
  categoriaId: 1,
  precio: 9900,
  manejaVariantes: false,
  variantes: [{ costo: 1500.5, stockMinimo: 2 }],
};

const SOLICITUD_VARIANTES: SolicitudCrearProducto = {
  ...SOLICITUD_SIMPLE,
  manejaVariantes: true,
  variantes: [
    { nombre: 'Rojo', codigo: 'p-100-r', costo: 1000, stockMinimo: 1 },
    { nombre: 'Azul', costo: 1000, stockMinimo: 1 },
  ],
};

describe('calcularPrecioVigente', function () {
  it('toma el más reciente que no supera la fecha actual e ignora los futuros', function () {
    const precios = [
      { precio: 1000, vigenteDesde: new Date('2026-01-01T00:00:00Z') },
      { precio: 3000, vigenteDesde: new Date('2026-12-01T00:00:00Z') },
      { precio: 2000, vigenteDesde: new Date('2026-09-01T00:00:00Z') },
    ];

    expect(calcularPrecioVigente(precios, AHORA)).toBe(2000);
  });

  it('devuelve null si solo hay precios futuros o ninguno', function () {
    expect(
      calcularPrecioVigente(
        [{ precio: 3000, vigenteDesde: new Date('2027-01-01T00:00:00Z') }],
        AHORA,
      ),
    ).toBeNull();
    expect(calcularPrecioVigente([], AHORA)).toBeNull();
  });
});

describe('InventarioService (reglas)', function () {
  let servicio: InventarioService;
  const repositorio = {
    listarCategorias: jest.fn(),
    buscarCategoriaPorId: jest.fn(),
    buscarCategoriaPorNombre: jest.fn(),
    crearCategoria: jest.fn(),
    listarProductos: jest.fn(),
    buscarProductoPorId: jest.fn(),
    buscarPrecioProgramado: jest.fn(),
    buscarProductoPorCodigo: jest.fn(),
    buscarVariantesPorCodigos: jest.fn(),
    crearProducto: jest.fn(),
    actualizarProducto: jest.fn(),
    enTransaccion: jest.fn(),
  };

  beforeEach(async function () {
    Object.values(repositorio).forEach(function (simulado) {
      simulado.mockReset();
    });
    repositorio.buscarCategoriaPorId.mockResolvedValue(CATEGORIA);
    repositorio.buscarProductoPorCodigo.mockResolvedValue(null);
    repositorio.buscarVariantesPorCodigos.mockResolvedValue([]);
    repositorio.crearProducto.mockResolvedValue(crearProducto());
    repositorio.enTransaccion.mockImplementation(function (
      operacion: (tx: Transaccion) => Promise<unknown>,
    ) {
      return operacion(TX_REGLAS);
    });
    const modulo = await Test.createTestingModule({
      providers: [
        InventarioService,
        { provide: InventarioRepository, useValue: repositorio },
        { provide: MovimientosService, useValue: { aplicarMovimientos: jest.fn() } },
      ],
    }).compile();
    servicio = modulo.get(InventarioService);
  });

  describe('cálculos de la respuesta', function () {
    it('calcula disponible, total, bajoMinimo y convierte los Decimal a number', async function () {
      repositorio.listarProductos.mockResolvedValue([
        crearProducto({
          manejaVariantes: true,
          variantes: [
            crearVariante(1, {
              nombre: 'Rojo',
              stockActual: 10,
              stockReservado: 4,
              stockMinimo: 7,
            }),
            crearVariante(2, { nombre: 'Azul', stockActual: 8, stockReservado: 0, stockMinimo: 2 }),
            crearVariante(3, {
              nombre: 'Verde',
              stockActual: 0,
              stockReservado: 0,
              stockMinimo: 9,
              activo: false,
            }),
          ],
        }),
      ]);

      const [producto] = await servicio.listarProductos({});

      expect(producto.stockDisponibleTotal).toBe(14);
      expect(producto.bajoMinimo).toBe(true);
      expect(producto.precioVigente).toBe(9900);
      expect(typeof producto.precioVigente).toBe('number');
    });

    it('bajoMinimo es falso si ninguna variante activa está por debajo', async function () {
      repositorio.buscarProductoPorId.mockResolvedValue(
        crearProducto({
          variantes: [crearVariante(1, { stockActual: 5, stockReservado: 1, stockMinimo: 4 })],
        }),
      );

      const producto = await servicio.obtenerProducto(1, PERMISOS_ROL_PREDETERMINADO.encargada);

      expect(producto.bajoMinimo).toBe(false);
      expect(producto.variantes[0]).toMatchObject({ stockDisponible: 4, costoPromedio: 1500.5 });
    });

    it('obtenerProducto responde 404 si no existe', async function () {
      repositorio.buscarProductoPorId.mockResolvedValue(null);

      await expect(
        servicio.obtenerProducto(9, PERMISOS_ROL_PREDETERMINADO.encargada),
      ).rejects.toThrow(new NotFoundException('El producto no existe'));
    });
  });

  describe('coherencia de variantes', function () {
    it.each([
      [
        'sin variantes con dos elementos',
        {
          ...SOLICITUD_SIMPLE,
          variantes: [
            { costo: 1, stockMinimo: 0 },
            { costo: 1, stockMinimo: 0 },
          ],
        },
        'Un producto sin variantes debe tener exactamente una variante',
      ],
      [
        'sin variantes con nombre',
        { ...SOLICITUD_SIMPLE, variantes: [{ nombre: 'Roja', costo: 1, stockMinimo: 0 }] },
        'La variante de un producto sin variantes no lleva nombre; se llama automáticamente "Única"',
      ],
      [
        'con variantes y una sola',
        { ...SOLICITUD_VARIANTES, variantes: [{ nombre: 'Rojo', costo: 1, stockMinimo: 0 }] },
        'Un producto con variantes debe tener al menos dos variantes',
      ],
      [
        'con variantes y una sin nombre',
        {
          ...SOLICITUD_VARIANTES,
          variantes: [
            { nombre: 'Rojo', costo: 1, stockMinimo: 0 },
            { costo: 1, stockMinimo: 0 },
          ],
        },
        'Cada variante debe tener un nombre',
      ],
      [
        'con nombres repetidos sin distinguir mayúsculas',
        {
          ...SOLICITUD_VARIANTES,
          variantes: [
            { nombre: 'Rojo', costo: 1, stockMinimo: 0 },
            { nombre: ' rojo ', costo: 1, stockMinimo: 0 },
          ],
        },
        'El nombre de variante "rojo" está repetido',
      ],
    ])(
      'rechaza %s',
      async function (_caso: string, solicitud: SolicitudCrearProducto, mensaje: string) {
        await expect(
          servicio.crearProducto(solicitud, 2, PERMISOS_ROL_PREDETERMINADO.encargada),
        ).rejects.toThrow(new BadRequestException(mensaje));
        expect(repositorio.crearProducto).not.toHaveBeenCalled();
      },
    );
  });

  describe('crearProducto', function () {
    it('rechaza una categoría inexistente', async function () {
      repositorio.buscarCategoriaPorId.mockResolvedValue(null);

      await expect(
        servicio.crearProducto(SOLICITUD_SIMPLE, 2, PERMISOS_ROL_PREDETERMINADO.encargada),
      ).rejects.toThrow(new BadRequestException('La categoría no existe'));
    });

    it('crea la variante "Única" con el código en mayúsculas y el usuario de la sesión', async function () {
      await servicio.crearProducto(SOLICITUD_SIMPLE, 2, PERMISOS_ROL_PREDETERMINADO.encargada);

      expect(repositorio.crearProducto).toHaveBeenCalledWith(
        {
          codigo: 'P-100',
          nombre: 'Producto',
          descripcion: null,
          categoriaId: 1,
          manejaVariantes: false,
          precio: 9900,
          descuentoPorcentaje: null,
          usuarioId: 2,
          variantes: [{ nombre: 'Única', codigo: null, costo: 1500.5, stockMinimo: 2 }],
        },
        expect.any(Date),
        TX_REGLAS,
      );
    });

    it('normaliza los códigos de variante y los verifica', async function () {
      await servicio.crearProducto(SOLICITUD_VARIANTES, 2, PERMISOS_ROL_PREDETERMINADO.encargada);

      expect(repositorio.buscarVariantesPorCodigos).toHaveBeenCalledWith(['P-100-R']);
      const [datos] = repositorio.crearProducto.mock.calls[0] as [{ variantes: unknown[] }];
      expect(datos.variantes).toEqual([
        { nombre: 'Rojo', codigo: 'P-100-R', costo: 1000, stockMinimo: 1 },
        { nombre: 'Azul', codigo: null, costo: 1000, stockMinimo: 1 },
      ]);
    });

    it('rechaza códigos de variante repetidos en la misma solicitud sin distinguir mayúsculas', async function () {
      const solicitud = {
        ...SOLICITUD_VARIANTES,
        variantes: [
          { nombre: 'Rojo', codigo: 'p-100-x', costo: 1, stockMinimo: 0 },
          { nombre: 'Azul', codigo: 'P-100-X', costo: 1, stockMinimo: 0 },
        ],
      };

      await expect(
        servicio.crearProducto(solicitud, 2, PERMISOS_ROL_PREDETERMINADO.encargada),
      ).rejects.toThrow(
        new BadRequestException('El código de variante P-100-X está repetido en el formulario'),
      );
      expect(repositorio.buscarVariantesPorCodigos).not.toHaveBeenCalled();
    });

    it('responde 409 si el código de producto ya existe', async function () {
      repositorio.buscarProductoPorCodigo.mockResolvedValue({ id: 5, codigo: 'P-100' });

      await expect(
        servicio.crearProducto(SOLICITUD_SIMPLE, 2, PERMISOS_ROL_PREDETERMINADO.encargada),
      ).rejects.toThrow(new ConflictException('El código de producto P-100 ya está registrado'));
    });

    it('responde 409 si un código de variante ya existe', async function () {
      repositorio.buscarVariantesPorCodigos.mockResolvedValue([{ id: 9, codigo: 'P-100-R' }]);

      await expect(
        servicio.crearProducto(SOLICITUD_VARIANTES, 2, PERMISOS_ROL_PREDETERMINADO.encargada),
      ).rejects.toThrow(new ConflictException('El código de variante P-100-R ya está registrado'));
    });

    it.each([
      ['productos', 'productos_codigo_key', 'El código de producto P-100 ya está registrado'],
      ['variantes', 'variantes_codigo_key', 'Un código de variante ya está registrado'],
    ])(
      'convierte un P2002 de %s en 409',
      async function (tabla: string, indice: string, mensaje: string) {
        repositorio.crearProducto.mockRejectedValue(crearErrorUnico(tabla, indice));

        await expect(
          servicio.crearProducto(SOLICITUD_SIMPLE, 2, PERMISOS_ROL_PREDETERMINADO.encargada),
        ).rejects.toThrow(new ConflictException(mensaje));
      },
    );

    it('relanza otros errores', async function () {
      const otro = new Error('fallo');
      repositorio.crearProducto.mockRejectedValue(otro);

      await expect(
        servicio.crearProducto(SOLICITUD_SIMPLE, 2, PERMISOS_ROL_PREDETERMINADO.encargada),
      ).rejects.toBe(otro);
    });
  });

  describe('actualizarProducto y categorías', function () {
    it('responde 404 al actualizar un producto inexistente', async function () {
      repositorio.buscarProductoPorId.mockResolvedValue(null);

      await expect(
        servicio.actualizarProducto(9, { nombre: 'X' }, PERMISOS_ROL_PREDETERMINADO.encargada),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('rechaza cambiar a una categoría inexistente', async function () {
      repositorio.buscarProductoPorId.mockResolvedValue(crearProducto());
      repositorio.buscarCategoriaPorId.mockResolvedValue(null);

      await expect(
        servicio.actualizarProducto(1, { categoriaId: 99 }, PERMISOS_ROL_PREDETERMINADO.encargada),
      ).rejects.toThrow(new BadRequestException('La categoría no existe'));
      expect(repositorio.actualizarProducto).not.toHaveBeenCalled();
    });

    it('rechaza una categoría repetida sin distinguir mayúsculas', async function () {
      repositorio.buscarCategoriaPorNombre.mockResolvedValue(CATEGORIA);

      await expect(servicio.crearCategoria({ nombre: ' HOGAR ' })).rejects.toThrow(
        new ConflictException('La categoría ya existe'),
      );
      expect(repositorio.buscarCategoriaPorNombre).toHaveBeenCalledWith('HOGAR');
    });

    it('convierte un P2002 de categorías en 409', async function () {
      repositorio.buscarCategoriaPorNombre.mockResolvedValue(null);
      repositorio.crearCategoria.mockRejectedValue(
        crearErrorUnico('categorias', 'categorias_nombre_key'),
      );

      await expect(servicio.crearCategoria({ nombre: 'Nueva' })).rejects.toThrow(
        new ConflictException('La categoría ya existe'),
      );
    });
  });
});
