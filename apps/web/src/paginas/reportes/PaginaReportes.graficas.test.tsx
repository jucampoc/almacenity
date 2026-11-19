import type {
  ReporteProductos,
  ReporteUtilidad,
  ReporteVentas,
  UsuarioSesion,
} from '@almacenity/tipos';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  obtenerReporteProductos,
  obtenerReporteUtilidad,
  obtenerReporteVentas,
} from '../../api/reportes';
import { renderizarComo } from '../../pruebas/catalogo';
import { formatearPesos } from '../../utilidades/formato';

vi.mock('../../api/reportes', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/reportes')>();
  return {
    ...original,
    obtenerReporteVentas: vi.fn(),
    obtenerReporteUtilidad: vi.fn(),
    obtenerReporteProductos: vi.fn(),
  };
});

const ventasSimulado = vi.mocked(obtenerReporteVentas);
const utilidadSimulado = vi.mocked(obtenerReporteUtilidad);
const productosSimulado = vi.mocked(obtenerReporteProductos);
const AHORA = new Date('2026-11-18T15:00:00.000Z');
const RANGO = '?desde=2026-11-01&hasta=2026-11-18';
const DUENO: UsuarioSesion = { id: 1, nombre: 'Dueño', rol: 'dueno' };
const DIA_BOGOTA = new Intl.DateTimeFormat('es-CO', {
  dateStyle: 'medium',
  timeZone: 'America/Bogota',
});

const VENTAS: ReporteVentas = {
  desde: '2026-11-01',
  hasta: '2026-11-18',
  cantidad: 7,
  total: 350000.5,
  dias: [
    { fecha: '2026-11-03', cantidad: 3, total: 100000.25 },
    { fecha: '2026-11-10', cantidad: 4, total: 250000.25 },
  ],
};

const UTILIDAD: ReporteUtilidad = {
  desde: '2026-11-01',
  hasta: '2026-11-18',
  ventasBrutas: 1,
  creditosAprobados: 2,
  ventasNetas: 3,
  costoVendido: 4,
  utilidadBruta: 5,
  margen: 0.5,
  lineasSinCosto: 0,
  dias: [
    {
      fecha: '2026-11-04',
      ventasBrutas: 300000.1,
      creditosAprobados: 10000.2,
      ventasNetas: 290000.3,
      costoVendido: 200000.4,
      utilidadBruta: 90000.5,
    },
    {
      fecha: '2026-11-08',
      ventasBrutas: 0,
      creditosAprobados: 7000,
      ventasNetas: -7000,
      costoVendido: 0,
      utilidadBruta: -7000,
    },
  ],
};

const PRODUCTOS: ReporteProductos = {
  desde: '2026-11-01',
  hasta: '2026-11-18',
  limite: 20,
  total: 2,
  productos: [
    {
      posicion: 1,
      producto: { codigo: 'CAM-1', nombre: 'Camiseta' },
      variante: { codigo: 'CAM-1-R', nombre: 'Roja' },
      unidadesEntregadas: 12,
      ventasBrutas: 240000.5,
    },
    {
      posicion: 2,
      producto: { codigo: 'ESC-1', nombre: 'Escoba' },
      variante: null,
      unidadesEntregadas: 1,
      ventasBrutas: 8000,
    },
  ],
};

function normalizar(texto: string | null): string {
  return (texto ?? '').replace(/\s+/g, ' ').trim();
}

function pesos(valor: number): string {
  return normalizar(formatearPesos(valor));
}

function dia(fecha: string): string {
  return normalizar(DIA_BOGOTA.format(new Date(`${fecha}T17:00:00.000Z`)));
}

function detalle(titulo: string) {
  return screen.getByRole('region', { name: `Detalle de ${titulo}` });
}

function cifras(titulo: string) {
  const panel = detalle(titulo);
  const valores = within(panel).queryAllByRole('definition');
  return within(panel)
    .queryAllByRole('term')
    .map(function (termino, indice) {
      return `${termino.textContent}=${normalizar(valores[indice].textContent)}`;
    });
}

function columnaDe(figura: HTMLElement, fecha: string) {
  return within(figura).getByRole('button', { name: new RegExp(`^${dia(fecha)}:`) });
}

describe('PaginaReportes: gráficas interactivas', function () {
  beforeEach(function () {
    vi.useFakeTimers({ now: AHORA, shouldAdvanceTime: true });
    ventasSimulado.mockReset();
    utilidadSimulado.mockReset();
    productosSimulado.mockReset();
    ventasSimulado.mockResolvedValue(VENTAS);
    utilidadSimulado.mockResolvedValue(UTILIDAD);
    productosSimulado.mockResolvedValue(PRODUCTOS);
  });

  afterEach(function () {
    vi.useRealTimers();
  });

  it('en Facturación por día muestra fecha, total facturado y cantidad de facturas del día explorado', async function () {
    renderizarComo(DUENO, `/reportes${RANGO}`);

    const figura = await screen.findByRole('figure', { name: 'Facturación por día' });
    fireEvent.mouseEnter(columnaDe(figura, '2026-11-10'));

    expect(within(detalle('Facturación por día')).getByText(dia('2026-11-10'))).toBeInTheDocument();
    expect(cifras('Facturación por día')).toEqual([
      `Total facturado=${pesos(250000.25)}`,
      'Facturas=4 facturas',
    ]);
  });

  it('en Utilidad bruta por día muestra las cinco cifras del día tal como llegan y marca la pérdida', async function () {
    const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderizarComo(DUENO, `/reportes/facturacion${RANGO}`);

    const figura = await screen.findByRole('figure', { name: 'Utilidad bruta por día' });
    await usuario.click(columnaDe(figura, '2026-11-04'));

    expect(cifras('Utilidad bruta por día')).toEqual([
      `Ventas brutas=${pesos(300000.1)}`,
      `Créditos por devoluciones=${pesos(10000.2)}`,
      `Ventas netas=${pesos(290000.3)}`,
      `Costo vendido=${pesos(200000.4)}`,
      `Utilidad bruta=${pesos(90000.5)}`,
    ]);

    await usuario.click(columnaDe(figura, '2026-11-08'));

    expect(detalle('Utilidad bruta por día')).toHaveTextContent(dia('2026-11-08'));
    expect(cifras('Utilidad bruta por día')).toContain(`Utilidad bruta (pérdida)=${pesos(-7000)}`);
    expect(figura.querySelector('[data-serie="perdida"]')).toHaveClass('bg-peligro');
  });

  it('en el ranking muestra nombre, variante, unidades y ventas brutas del producto, en Resumen y en Productos', async function () {
    const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderizarComo(DUENO, `/reportes${RANGO}`);

    const resumen = await screen.findByRole('figure', { name: 'Productos más entregados' });
    await usuario.click(within(resumen).getByRole('button', { name: /Escoba/ }));

    expect(detalle('Productos más entregados')).toHaveTextContent('Escoba');
    expect(cifras('Productos más entregados')).toEqual([
      'Variante=Sin variante',
      'Unidades entregadas=1 unidad',
      `Ventas brutas=${pesos(8000)}`,
    ]);

    await usuario.click(
      within(screen.getByRole('navigation', { name: 'Secciones de reportes' })).getByRole('link', {
        name: 'Productos',
      }),
    );
    const ranking = await screen.findByRole('figure', {
      name: 'Los 2 con más unidades entregadas',
    });
    fireEvent.focus(within(ranking).getByRole('button', { name: /Camiseta/ }));

    expect(cifras('Los 2 con más unidades entregadas')).toEqual([
      'Variante=Roja',
      'Unidades entregadas=12 unidades',
      `Ventas brutas=${pesos(240000.5)}`,
    ]);
  });

  it('con un toque en pantalla táctil el detalle queda visible y se puede cerrar', async function () {
    const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderizarComo(DUENO, `/reportes/facturacion${RANGO}`);

    const figura = await screen.findByRole('figure', { name: 'Facturación por día' });
    const columna = columnaDe(figura, '2026-11-03');
    await usuario.pointer({ keys: '[TouchA]', target: columna });

    expect(columna).toHaveAttribute('aria-pressed', 'true');
    expect(cifras('Facturación por día')).toEqual([
      `Total facturado=${pesos(100000.25)}`,
      'Facturas=3 facturas',
    ]);

    await usuario.click(
      within(detalle('Facturación por día')).getByRole('button', { name: 'Cerrar detalle' }),
    );

    expect(cifras('Facturación por día')).toEqual([]);
  });

  it('al cambiar el rango no queda seleccionado el día anterior aunque siga existiendo', async function () {
    const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderizarComo(DUENO, `/reportes/facturacion${RANGO}`);
    const figura = await screen.findByRole('figure', { name: 'Facturación por día' });
    await usuario.click(columnaDe(figura, '2026-11-10'));
    expect(cifras('Facturación por día')).toHaveLength(2);

    fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2026-11-02' } });

    await waitFor(function () {
      expect(ventasSimulado).toHaveBeenLastCalledWith({ desde: '2026-11-02', hasta: '2026-11-18' });
    });
    const nueva = await screen.findByRole('figure', { name: 'Facturación por día' });
    await waitFor(function () {
      expect(cifras('Facturación por día')).toEqual([]);
    });
    expect(columnaDe(nueva, '2026-11-10')).toHaveAttribute('aria-pressed', 'false');
    expect(within(nueva).queryByRole('button', { pressed: true })).not.toBeInTheDocument();
  });

  it('al volver a un rango ya consultado tampoco conserva la selección del rango anterior', async function () {
    const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderizarComo(DUENO, `/reportes/facturacion${RANGO}`);
    await screen.findByRole('figure', { name: 'Facturación por día' });

    fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2026-11-02' } });
    const otra = await screen.findByRole('figure', { name: 'Facturación por día' });
    await waitFor(function () {
      expect(ventasSimulado).toHaveBeenCalledTimes(2);
    });
    await usuario.click(columnaDe(otra, '2026-11-10'));
    expect(cifras('Facturación por día')).toHaveLength(2);

    fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2026-11-01' } });

    await waitFor(function () {
      expect(cifras('Facturación por día')).toEqual([]);
    });
    const vuelta = screen.getByRole('figure', { name: 'Facturación por día' });
    expect(within(vuelta).queryByRole('button', { pressed: true })).not.toBeInTheDocument();
  });

  it('sin datos no muestra gráficas ni paneles de detalle', async function () {
    ventasSimulado.mockResolvedValue({ ...VENTAS, cantidad: 0, total: 0, dias: [] });
    utilidadSimulado.mockResolvedValue({ ...UTILIDAD, dias: [] });
    renderizarComo(DUENO, `/reportes/facturacion${RANGO}`);

    expect(await screen.findByText('No hay facturas en este período')).toBeInTheDocument();
    expect(
      await screen.findByText('No hay entregas ni devoluciones en este período'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('figure')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /^Detalle de/ })).not.toBeInTheDocument();
  });

  it('las tablas accesibles siguen siendo equivalentes a las gráficas', async function () {
    renderizarComo(DUENO, `/reportes/facturacion${RANGO}`);

    const utilidad = await screen.findByRole('figure', { name: 'Utilidad bruta por día' });
    expect(
      within(within(utilidad).getByRole('table', { name: 'Utilidad bruta por día' }))
        .getAllByRole('row')
        .slice(1)
        .map(function (fila) {
          return normalizar(fila.textContent);
        }),
    ).toEqual([`${dia('2026-11-04')}${pesos(90000.5)}`, `${dia('2026-11-08')}${pesos(-7000)}`]);
    expect(screen.getByRole('table', { name: 'Utilidad por día' })).toBeInTheDocument();
  });
});
