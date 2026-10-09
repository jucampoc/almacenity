import { Test } from '@nestjs/testing';
import { Prisma } from '../../generated/prisma/client';
import {
  AlertasStockRepository,
  condicionesAlertas,
  patronBusqueda,
  type FilaAlerta,
} from './alertas-stock.repository';
import { AlertasStockService } from './alertas-stock.service';

function crearFila(cambios: Partial<FilaAlerta> = {}): FilaAlerta {
  return {
    varianteId: 1,
    varianteNombre: 'Única',
    stockActual: 3,
    stockReservado: 0,
    stockMinimo: 8,
    costoPromedio: new Prisma.Decimal('7000.00'),
    productoId: 2,
    productoCodigo: 'P-002',
    productoNombre: 'Trapero de algodón',
    manejaVariantes: false,
    categoriaId: 1,
    categoriaNombre: 'Aseo',
    ubicacionId: null,
    cuarto: null,
    caja: null,
    fotoUrl: null,
    fotoMiniatura: null,
    ...cambios,
  };
}

describe('AlertasStockService', function () {
  let servicio: AlertasStockService;
  const repositorio = { listarAlertas: jest.fn(), contarAlertas: jest.fn() };

  beforeEach(async function () {
    repositorio.listarAlertas.mockReset();
    repositorio.contarAlertas.mockReset();
    const modulo = await Test.createTestingModule({
      providers: [AlertasStockService, { provide: AlertasStockRepository, useValue: repositorio }],
    }).compile();
    servicio = modulo.get(AlertasStockService);
  });

  async function ordenDe(filas: FilaAlerta[]): Promise<number[]> {
    repositorio.listarAlertas.mockResolvedValue(filas);
    return (await servicio.listarAlertas({})).map(function (alerta) {
      return alerta.varianteId;
    });
  }

  it('pone las agotadas antes que las que solo están bajo el mínimo', async function () {
    expect(
      await ordenDe([
        crearFila({ varianteId: 1, stockActual: 1, stockMinimo: 100 }),
        crearFila({ varianteId: 2, stockActual: 4, stockReservado: 4, stockMinimo: 5 }),
      ]),
    ).toEqual([2, 1]);
  });

  it('ordena por menor proporción disponible/mínimo', async function () {
    expect(
      await ordenDe([
        crearFila({ varianteId: 1, stockActual: 3, stockMinimo: 8 }),
        crearFila({ varianteId: 2, stockActual: 2, stockMinimo: 5 }),
        crearFila({ varianteId: 3, stockActual: 1, stockMinimo: 10 }),
      ]),
    ).toEqual([3, 1, 2]);
  });

  it('con la misma proporción desempata por producto y luego por variante', async function () {
    expect(
      await ordenDe([
        crearFila({
          varianteId: 1,
          productoNombre: 'Toalla de baño',
          varianteNombre: 'Gris',
          manejaVariantes: true,
          stockActual: 2,
          stockMinimo: 4,
        }),
        crearFila({
          varianteId: 2,
          productoNombre: 'Toalla de baño',
          varianteNombre: 'Azul',
          manejaVariantes: true,
          stockActual: 1,
          stockMinimo: 2,
        }),
        crearFila({ varianteId: 3, productoNombre: 'Cortina', stockActual: 3, stockMinimo: 6 }),
        crearFila({ varianteId: 4, stockActual: 0, productoNombre: 'Olla' }),
        crearFila({ varianteId: 5, stockActual: 0, productoNombre: 'Escoba' }),
      ]),
    ).toEqual([5, 4, 3, 2, 1]);
  });

  it('calcula disponible, faltante, agotado y valor de reposición con decimales', async function () {
    repositorio.listarAlertas.mockResolvedValue([
      crearFila({
        stockActual: 10,
        stockReservado: 7,
        stockMinimo: 8,
        costoPromedio: new Prisma.Decimal('14417.08'),
      }),
      crearFila({
        varianteId: 9,
        stockActual: 5,
        stockReservado: 5,
        stockMinimo: 3,
        costoPromedio: new Prisma.Decimal('0.1'),
      }),
    ]);

    const [agotada, baja] = await servicio.listarAlertas({});

    expect(baja).toMatchObject({
      stockDisponible: 3,
      faltante: 5,
      agotado: false,
      costoPromedio: 14417.08,
      valorReposicion: 72085.4,
    });
    expect(agotada).toMatchObject({
      varianteId: 9,
      stockDisponible: 0,
      faltante: 3,
      agotado: true,
      valorReposicion: 0.3,
    });
  });

  it('variante es null si el producto no maneja variantes y arma producto, foto y ubicación', async function () {
    repositorio.listarAlertas.mockResolvedValue([
      crearFila({ ubicacionId: 1, cuarto: 'Cuarto 1', caja: 'Caja 1' }),
      crearFila({
        varianteId: 8,
        varianteNombre: 'Azul',
        manejaVariantes: true,
        stockActual: 2,
        stockMinimo: 5,
        fotoUrl: '/api/archivos/a.webp',
        fotoMiniatura: '/api/archivos/a-miniatura.webp',
      }),
    ]);

    const [trapero, azul] = await servicio.listarAlertas({});

    expect(trapero.variante).toBeNull();
    expect(trapero.producto).toEqual({
      id: 2,
      codigo: 'P-002',
      nombre: 'Trapero de algodón',
      fotoPrincipal: null,
      ubicacion: { id: 1, cuarto: 'Cuarto 1', caja: 'Caja 1' },
      categoria: { id: 1, nombre: 'Aseo' },
    });
    expect(azul.variante).toBe('Azul');
    expect(azul.producto.fotoPrincipal).toEqual({
      url: '/api/archivos/a.webp',
      urlMiniatura: '/api/archivos/a-miniatura.webp',
    });
  });

  it('pasa los filtros al repositorio y devuelve el resumen', async function () {
    repositorio.listarAlertas.mockResolvedValue([]);
    repositorio.contarAlertas.mockResolvedValue({ total: 2, agotadas: 0 });

    await servicio.listarAlertas({ categoriaId: 3, busqueda: 'toa' });

    expect(repositorio.listarAlertas).toHaveBeenCalledWith({ categoriaId: 3, busqueda: 'toa' });
    expect(await servicio.obtenerResumen()).toEqual({ total: 2, agotadas: 0 });
  });
});

describe('condicionesAlertas', function () {
  it('sin filtros solo tiene las condiciones base', function () {
    const sql = condicionesAlertas({});

    expect(sql.sql).toBe(
      'v.activo AND p.activo AND v.stock_minimo > 0 AND (v.stock_actual - v.stock_reservado) < v.stock_minimo',
    );
    expect(sql.values).toEqual([]);
  });

  it('el texto del usuario va como parámetro y nunca dentro del SQL', function () {
    const texto = "x' OR 1=1; --";
    const sql = condicionesAlertas({ categoriaId: 2, busqueda: texto });

    expect(sql.sql).not.toContain(texto);
    expect(sql.sql).toContain('p.categoria_id = ?');
    expect(sql.sql).toContain('(p.nombre ILIKE ? OR p.codigo ILIKE ? OR v.codigo ILIKE ?)');
    expect(sql.values).toEqual([2, `%${texto}%`, `%${texto}%`, `%${texto}%`]);
  });

  it('escapa los comodines de LIKE', function () {
    expect(patronBusqueda('50%_a\\b')).toBe('%50\\%\\_a\\\\b%');
  });
});
