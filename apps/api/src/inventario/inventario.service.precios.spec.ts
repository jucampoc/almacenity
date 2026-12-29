import { PERMISOS_ROL_PREDETERMINADO } from '@almacenity/tipos';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Origen, Prisma } from '../generated/prisma/client';
import { InventarioRepository, type ProductoConRelaciones } from './inventario.repository';
import { calcularEstadosPrecios, InventarioService } from './inventario.service';
import { MovimientosService } from './movimientos/movimientos.service';

const AHORA = new Date('2026-10-06T17:00:00.000Z');
const USUARIO = { id: 2, nombre: 'Encargada' };

function crearPrecio(id: number, precio: string, vigenteDesde: string, productoId = 1) {
  return {
    id,
    empresaId: 1,
    productoId,
    precio: new Prisma.Decimal(precio),
    vigenteDesde: new Date(vigenteDesde),
    usuarioId: USUARIO.id,
    origen: Origen.persona,
    creadoEn: AHORA,
    actualizadoEn: AHORA,
    usuario: USUARIO,
  };
}

function crearProducto(cambios: Partial<ProductoConRelaciones> = {}): ProductoConRelaciones {
  return {
    id: 1,
    empresaId: 1,
    codigo: 'P-001',
    nombre: 'Escoba plástica',
    descripcion: null,
    categoriaId: 1,
    ubicacionId: null,
    manejaVariantes: false,
    activo: true,
    descuentoPorcentaje: null,
    precioMayorista: null,
    creadoEn: AHORA,
    actualizadoEn: AHORA,
    categoria: { id: 1, empresaId: 1, nombre: 'Aseo', creadoEn: AHORA, actualizadoEn: AHORA },
    ubicacion: null,
    variantes: [],
    fotos: [],
    precios: [crearPrecio(1, '9900.00', '2026-10-01T05:00:00.000Z')],
    ...cambios,
  };
}

describe('calcularEstadosPrecios', function () {
  it('marca un solo vigente, los futuros como programados y el resto como anteriores', function () {
    const precios = [
      crearPrecio(5, '13000', '2026-11-01T05:00:00.000Z'),
      crearPrecio(4, '12000', '2026-10-14T05:00:00.000Z'),
      crearPrecio(3, '11000', '2026-10-06T15:00:00.000Z'),
      crearPrecio(2, '10000', '2026-10-06T05:00:00.000Z'),
      crearPrecio(1, '9900', '2026-09-01T05:00:00.000Z'),
    ];

    const estados = calcularEstadosPrecios(precios, AHORA);

    expect(Object.fromEntries(estados)).toEqual({
      5: 'programado',
      4: 'programado',
      3: 'vigente',
      2: 'anterior',
      1: 'anterior',
    });
  });

  it('con la misma fecha de inicio el de mayor id es el vigente', function () {
    const estados = calcularEstadosPrecios(
      [
        crearPrecio(1, '9900', '2026-10-06T05:00:00.000Z'),
        crearPrecio(2, '10000', '2026-10-06T05:00:00.000Z'),
      ],
      AHORA,
    );

    expect(estados.get(2)).toBe('vigente');
    expect(estados.get(1)).toBe('anterior');
  });

  it('un precio que inicia exactamente ahora ya es vigente', function () {
    expect(
      calcularEstadosPrecios([crearPrecio(1, '9900', AHORA.toISOString())], AHORA).get(1),
    ).toBe('vigente');
  });

  it('sin precios pasados no hay vigente', function () {
    const estados = calcularEstadosPrecios(
      [crearPrecio(1, '9900', '2026-12-01T05:00:00.000Z')],
      AHORA,
    );

    expect([...estados.values()]).toEqual(['programado']);
  });
});

describe('InventarioService (precios)', function () {
  let servicio: InventarioService;
  const repositorio = {
    buscarProductoPorId: jest.fn(),
    buscarProductoExistente: jest.fn(),
    listarPrecios: jest.fn(),
    buscarPrecioProgramado: jest.fn(),
    buscarPrecioPorInicio: jest.fn(),
    buscarPrecio: jest.fn(),
    crearPrecio: jest.fn(),
    eliminarPrecioProgramado: jest.fn(),
  };

  beforeEach(async function () {
    jest.useFakeTimers({ now: AHORA });
    Object.values(repositorio).forEach(function (simulado) {
      simulado.mockReset();
    });
    repositorio.buscarProductoPorId.mockResolvedValue(crearProducto());
    repositorio.buscarProductoExistente.mockResolvedValue(crearProducto());
    repositorio.buscarPrecioProgramado.mockResolvedValue(null);
    repositorio.buscarPrecioPorInicio.mockResolvedValue(null);
    repositorio.crearPrecio.mockImplementation(function (datos: {
      precio: number;
      vigenteDesde: Date;
    }) {
      return Promise.resolve(
        crearPrecio(10, String(datos.precio), datos.vigenteDesde.toISOString()),
      );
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

  afterEach(function () {
    jest.useRealTimers();
  });

  describe('listarPrecios', function () {
    it('responde 404 si el producto no existe', async function () {
      repositorio.buscarProductoExistente.mockResolvedValue(null);

      await expect(servicio.listarPrecios(9)).rejects.toThrow(
        new NotFoundException('El producto no existe'),
      );
    });

    it('devuelve el historial con estado, usuario, origen y fechas ISO', async function () {
      repositorio.listarPrecios.mockResolvedValue([
        crearPrecio(3, '12000.50', '2026-10-14T05:00:00.000Z'),
        crearPrecio(2, '10000', '2026-10-06T05:00:00.000Z'),
        crearPrecio(1, '9900', '2026-09-01T05:00:00.000Z'),
      ]);

      const historial = await servicio.listarPrecios(1);

      expect(historial).toEqual([
        {
          id: 3,
          precio: 12000.5,
          vigenteDesde: '2026-10-14T05:00:00.000Z',
          estado: 'programado',
          usuario: USUARIO,
          origen: 'persona',
          creadoEn: AHORA.toISOString(),
        },
        expect.objectContaining({ id: 2, estado: 'vigente' }),
        expect.objectContaining({ id: 1, estado: 'anterior' }),
      ]);
    });
  });

  describe('programarPrecio', function () {
    it('responde 404 si el producto no existe', async function () {
      repositorio.buscarProductoPorId.mockResolvedValue(null);

      await expect(
        servicio.programarPrecio(9, { precio: 1, vigenteDesde: '2026-10-06' }, 2),
      ).rejects.toThrow(new NotFoundException('El producto no existe'));
    });

    it('rechaza un producto inactivo', async function () {
      repositorio.buscarProductoPorId.mockResolvedValue(crearProducto({ activo: false }));

      await expect(
        servicio.programarPrecio(1, { precio: 10000, vigenteDesde: '2026-10-14' }, 2),
      ).rejects.toThrow(new BadRequestException('El producto Escoba plástica está inactivo'));
      expect(repositorio.crearPrecio).not.toHaveBeenCalled();
    });

    it('rechaza una fecha anterior a hoy en Bogotá', async function () {
      await expect(
        servicio.programarPrecio(1, { precio: 10000, vigenteDesde: '2026-10-05' }, 2),
      ).rejects.toThrow(new BadRequestException('La fecha de inicio no puede ser anterior a hoy'));
      expect(repositorio.crearPrecio).not.toHaveBeenCalled();
    });

    it('toma hoy según Bogotá aunque en UTC ya sea el día siguiente', async function () {
      jest.setSystemTime(new Date('2026-10-07T03:00:00.000Z'));

      const precio = await servicio.programarPrecio(
        1,
        { precio: 10000, vigenteDesde: '2026-10-06' },
        2,
      );

      expect(precio.estado).toBe('vigente');
      expect(repositorio.crearPrecio).toHaveBeenCalledWith(
        expect.objectContaining({ vigenteDesde: new Date('2026-10-07T03:00:00.000Z') }),
      );
    });

    it('con fecha de hoy rige desde el momento actual, con el usuario y origen persona', async function () {
      const precio = await servicio.programarPrecio(
        1,
        { precio: 10500, vigenteDesde: '2026-10-06' },
        2,
      );

      expect(repositorio.crearPrecio).toHaveBeenCalledWith({
        productoId: 1,
        precio: 10500,
        vigenteDesde: AHORA,
        usuarioId: 2,
        origen: Origen.persona,
      });
      expect(repositorio.buscarPrecioPorInicio).not.toHaveBeenCalled();
      expect(precio).toMatchObject({
        precio: 10500,
        vigenteDesde: AHORA.toISOString(),
        estado: 'vigente',
      });
    });

    it('con fecha de hoy rechaza un precio igual al vigente', async function () {
      await expect(
        servicio.programarPrecio(1, { precio: 9900, vigenteDesde: '2026-10-06' }, 2),
      ).rejects.toThrow(new BadRequestException('El precio nuevo es igual al vigente'));
      expect(repositorio.crearPrecio).not.toHaveBeenCalled();
    });

    it('con fecha futura rige desde las 00:00 de ese día en Bogotá', async function () {
      const precio = await servicio.programarPrecio(
        1,
        { precio: 12000, vigenteDesde: '2026-10-14' },
        2,
      );

      const inicio = new Date('2026-10-14T05:00:00.000Z');
      expect(repositorio.buscarPrecioPorInicio).toHaveBeenCalledWith(1, inicio);
      expect(repositorio.crearPrecio).toHaveBeenCalledWith(
        expect.objectContaining({ vigenteDesde: inicio, origen: Origen.persona }),
      );
      expect(precio.estado).toBe('programado');
    });

    it('con fecha futura acepta un precio igual al vigente', async function () {
      await servicio.programarPrecio(1, { precio: 9900, vigenteDesde: '2026-10-14' }, 2);

      expect(repositorio.crearPrecio).toHaveBeenCalled();
    });

    it('responde 409 si ya hay un precio que inicia ese día', async function () {
      repositorio.buscarPrecioPorInicio.mockResolvedValue(
        crearPrecio(4, '12000', '2026-10-14T05:00:00.000Z'),
      );

      await expect(
        servicio.programarPrecio(1, { precio: 12500, vigenteDesde: '2026-10-14' }, 2),
      ).rejects.toThrow(
        new ConflictException(
          'Ya hay un precio que inicia el 14 de octubre de 2026; cancélalo para programar otro',
        ),
      );
      expect(repositorio.crearPrecio).not.toHaveBeenCalled();
    });
  });

  describe('programarPrecio con la restricción única', function () {
    it('convierte el P2002 del índice de inicio en el 409 de fecha repetida', async function () {
      repositorio.crearPrecio.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
          code: 'P2002',
          clientVersion: '7.10.0',
          meta: {
            driverAdapterError: {
              name: 'DriverAdapterError',
              cause: {
                kind: 'UniqueConstraintViolation',
                constraint: { index: 'precios_producto_id_vigente_desde_key' },
                table: 'precios',
              },
            },
          },
        }),
      );

      await expect(
        servicio.programarPrecio(1, { precio: 12500, vigenteDesde: '2026-10-14' }, 2),
      ).rejects.toThrow(
        new ConflictException(
          'Ya hay un precio que inicia el 14 de octubre de 2026; cancélalo para programar otro',
        ),
      );
    });

    it('no convierte otros errores', async function () {
      const error = new Error('conexión perdida');
      repositorio.crearPrecio.mockRejectedValue(error);

      await expect(
        servicio.programarPrecio(1, { precio: 12500, vigenteDesde: '2026-10-14' }, 2),
      ).rejects.toBe(error);
    });
  });

  describe('obtenerProducto', function () {
    it('calcula vigente y programado con el mismo instante', async function () {
      repositorio.buscarPrecioProgramado.mockResolvedValue(
        crearPrecio(4, '12000', '2026-10-14T05:00:00.000Z'),
      );

      const producto = await servicio.obtenerProducto(1, PERMISOS_ROL_PREDETERMINADO.encargada);

      expect(producto.precioVigente).toBe(9900);
      expect(producto.precioProgramado).toEqual({
        id: 4,
        precio: 12000,
        vigenteDesde: '2026-10-14T05:00:00.000Z',
      });
      const [[, ahoraDetalle]] = repositorio.buscarProductoPorId.mock.calls as [number, Date][];
      const [[, ahoraProgramado]] = repositorio.buscarPrecioProgramado.mock.calls as [
        number,
        Date,
      ][];
      expect(ahoraDetalle).toBe(ahoraProgramado);
      expect(ahoraDetalle).toEqual(AHORA);
    });

    it('sin precio futuro precioProgramado es null', async function () {
      expect(
        (await servicio.obtenerProducto(1, PERMISOS_ROL_PREDETERMINADO.encargada)).precioProgramado,
      ).toBeNull();
    });
  });

  describe('cancelarPrecio', function () {
    it('responde 404 si el precio no existe o es de otro producto', async function () {
      repositorio.buscarPrecio.mockResolvedValueOnce(null);
      repositorio.buscarPrecio.mockResolvedValueOnce(
        crearPrecio(4, '12000', '2026-10-14T05:00:00.000Z', 2),
      );

      await expect(servicio.cancelarPrecio(1, 99)).rejects.toThrow(
        new NotFoundException('El precio no existe'),
      );
      await expect(servicio.cancelarPrecio(1, 4)).rejects.toThrow(
        new NotFoundException('El precio no existe'),
      );
      expect(repositorio.eliminarPrecioProgramado).not.toHaveBeenCalled();
    });

    it.each([
      ['vigente', '2026-10-06T05:00:00.000Z'],
      ['que inicia justo ahora', AHORA.toISOString()],
      ['anterior', '2026-09-01T05:00:00.000Z'],
    ])('rechaza cancelar un precio %s', async function (_caso: string, vigenteDesde: string) {
      repositorio.buscarPrecio.mockResolvedValue(crearPrecio(4, '12000', vigenteDesde));

      await expect(servicio.cancelarPrecio(1, 4)).rejects.toThrow(
        new BadRequestException('Solo se pueden cancelar precios programados'),
      );
      expect(repositorio.eliminarPrecioProgramado).not.toHaveBeenCalled();
    });

    it('elimina un precio programado', async function () {
      repositorio.buscarPrecio.mockResolvedValue(
        crearPrecio(4, '12000', '2026-10-14T05:00:00.000Z'),
      );
      repositorio.eliminarPrecioProgramado.mockResolvedValue(true);

      await servicio.cancelarPrecio(1, 4);

      expect(repositorio.eliminarPrecioProgramado).toHaveBeenCalledWith(4, AHORA);
    });

    it('responde 400 si el precio empezó a regir antes de borrarlo', async function () {
      repositorio.buscarPrecio.mockResolvedValue(
        crearPrecio(4, '12000', '2026-10-14T05:00:00.000Z'),
      );
      repositorio.eliminarPrecioProgramado.mockResolvedValue(false);

      await expect(servicio.cancelarPrecio(1, 4)).rejects.toThrow(
        new BadRequestException('Solo se pueden cancelar precios programados'),
      );
    });
  });
});
