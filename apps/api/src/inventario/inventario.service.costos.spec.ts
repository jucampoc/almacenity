import { Test } from '@nestjs/testing';
import {
  PERMISOS_DESARROLLADOR,
  PERMISOS_ROL_PREDETERMINADO,
  type RolPredeterminado,
} from '@almacenity/tipos';
import { Prisma } from '../generated/prisma/client';
import { InventarioRepository, type ProductoConRelaciones } from './inventario.repository';
import { InventarioService } from './inventario.service';
import { MovimientosService } from './movimientos/movimientos.service';

const AHORA = new Date('2026-10-08T12:00:00.000Z');

function crearVariante(id: number, nombre: string) {
  return {
    id,
    empresaId: 1,
    productoId: 7,
    nombre,
    codigo: null,
    stockActual: 10,
    stockReservado: 2,
    stockMinimo: 5,
    costoPromedio: new Prisma.Decimal('14000.50'),
    activo: true,
    creadoEn: AHORA,
    actualizadoEn: AHORA,
  };
}

const TOALLA: ProductoConRelaciones = {
  id: 7,
  empresaId: 1,
  codigo: 'P-007',
  nombre: 'Toalla de baño',
  descripcion: null,
  categoriaId: 3,
  ubicacionId: null,
  manejaVariantes: true,
  activo: true,
  descuentoPorcentaje: null,
  precioMayorista: null,
  creadoEn: AHORA,
  actualizadoEn: AHORA,
  categoria: { id: 3, empresaId: 1, nombre: 'Hogar', creadoEn: AHORA, actualizadoEn: AHORA },
  ubicacion: null,
  variantes: [crearVariante(7, 'Blanca'), crearVariante(8, 'Azul')],
  fotos: [],
  precios: [],
};

function clavesConCosto(valor: unknown): string[] {
  if (Array.isArray(valor)) {
    return valor.flatMap(clavesConCosto);
  }
  if (valor !== null && typeof valor === 'object') {
    return Object.entries(valor).flatMap(function ([clave, interno]) {
      const propias = /costo|valorReposicion/i.test(clave) ? [clave] : [];
      return [...propias, ...clavesConCosto(interno)];
    });
  }
  return [];
}

describe('InventarioService (costos según el permiso)', function () {
  let servicio: InventarioService;
  const repositorio = {
    buscarProductoPorId: jest.fn(),
    buscarPrecioProgramado: jest.fn(),
    buscarVariante: jest.fn(),
    actualizarStockMinimo: jest.fn(),
  };

  beforeEach(async function () {
    repositorio.buscarProductoPorId.mockResolvedValue(TOALLA);
    repositorio.buscarPrecioProgramado.mockResolvedValue(null);
    repositorio.buscarVariante.mockResolvedValue(crearVariante(8, 'Azul'));
    repositorio.actualizarStockMinimo.mockResolvedValue(crearVariante(8, 'Azul'));
    const modulo = await Test.createTestingModule({
      providers: [
        InventarioService,
        { provide: InventarioRepository, useValue: repositorio },
        { provide: MovimientosService, useValue: {} },
      ],
    }).compile();
    servicio = modulo.get(InventarioService);
  });

  it('el detalle para el empacador no tiene ninguna clave de costo', async function () {
    const producto = await servicio.obtenerProducto(7, PERMISOS_ROL_PREDETERMINADO.empacador);

    expect(clavesConCosto(producto)).toEqual([]);
    for (const variante of producto.variantes) {
      expect(Object.keys(variante)).not.toContain('costoPromedio');
      expect(variante).toMatchObject({ stockDisponible: 8, stockMinimo: 5 });
    }
  });

  it.each(['encargada', 'dueno'] as const)(
    'el detalle para %s incluye el costo promedio de cada variante',
    async function (rol) {
      const producto = await servicio.obtenerProducto(7, PERMISOS_ROL_PREDETERMINADO[rol]);

      expect(
        producto.variantes.map(function (variante) {
          return 'costoPromedio' in variante ? variante.costoPromedio : null;
        }),
      ).toEqual([14000.5, 14000.5]);
    },
  );

  it.each([
    ['empacador', false],
    ['distribuidor', false],
    ['cliente', false],
    ['encargada', true],
    ['dueno', true],
  ] as [RolPredeterminado, boolean][])(
    'actualizarVariante para %s incluye el costo: %s',
    async function (rol: RolPredeterminado, conCosto: boolean) {
      const variante = await servicio.actualizarVariante(
        8,
        { stockMinimo: 3 },
        PERMISOS_ROL_PREDETERMINADO[rol],
      );

      expect('costoPromedio' in variante).toBe(conCosto);
    },
  );

  it('con los permisos del desarrollador no hay costos en el detalle ni al actualizar', async function () {
    const producto = await servicio.obtenerProducto(7, PERMISOS_DESARROLLADOR);
    const variante = await servicio.actualizarVariante(
      8,
      { stockMinimo: 3 },
      PERMISOS_DESARROLLADOR,
    );

    expect(JSON.stringify(producto)).not.toContain('costoPromedio');
    expect('costoPromedio' in variante).toBe(false);
  });

  it('el costo depende del permiso costos.ver y no del rol', async function () {
    const empacadorConCostos = [...PERMISOS_ROL_PREDETERMINADO.empacador, 'costos.ver'];
    const encargadaSinCostos = PERMISOS_ROL_PREDETERMINADO.encargada.filter(function (permiso) {
      return permiso !== 'costos.ver';
    });

    const conCosto = await servicio.obtenerProducto(7, empacadorConCostos);
    const sinCosto = await servicio.obtenerProducto(7, encargadaSinCostos);

    expect(clavesConCosto(conCosto)).not.toEqual([]);
    expect(clavesConCosto(sinCosto)).toEqual([]);
  });
});
