import type {
  FacturaCompletada,
  FacturaPorCobrarListada,
  PaginaFacturasCompletadas,
  PaginaFacturasPorCobrar,
} from '@almacenity/tipos';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  listarEfectivoEnRevision,
  listarFacturasCompletadas,
  listarFacturasPorCobrar,
  listarTransferenciasEnRevision,
} from '../../api/finanzas';
import { renderizarComo } from '../../pruebas/catalogo';
import { formatearFecha } from '../../utilidades/fechas';

vi.mock('../../api/finanzas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/finanzas')>();
  return {
    ...original,
    listarFacturasPorCobrar: vi.fn(),
    listarFacturasCompletadas: vi.fn(),
    listarTransferenciasEnRevision: vi.fn(),
    listarEfectivoEnRevision: vi.fn(),
  };
});

const pendientesSimulado = vi.mocked(listarFacturasPorCobrar);
const completadasSimulado = vi.mocked(listarFacturasCompletadas);
const DISTRIBUIDOR = { id: 4, nombre: 'Distribuidor de prueba', rol: 'distribuidor' as const };

const PENDIENTE: FacturaPorCobrarListada = {
  numero: 31,
  fecha: '2026-11-10T15:30:00.000Z',
  fechaVencimiento: null,
  total: 100000,
  saldo: 80000,
  cliente: { id: 4, nombre: 'Tienda La Esquina' },
  pedido: { numero: 57 },
  pagosPendientes: 0,
  disponible: 80000,
  totalAbonado: 20000,
  puedeRegistrarCobro: true,
};

const PAGINA_PENDIENTE: PaginaFacturasPorCobrar = {
  facturas: [PENDIENTE],
  total: 1,
  pagina: 1,
  porPagina: 20,
  totalPaginas: 1,
  resumen: { totalPorCobrar: 80000, antiguedadPromedioDias: 3 },
};

function completada(numero: number, cliente: string): FacturaCompletada {
  return {
    numero,
    fecha: '2026-11-01T15:00:00.000Z',
    total: 50000.5,
    totalAbonado: 50000.5,
    cliente: { id: numero, nombre: cliente },
    pedido: { numero: numero + 100 },
  };
}

function paginaCompletadas(
  facturas: FacturaCompletada[],
  pagina = 1,
  totalPaginas = 1,
  total = facturas.length,
): PaginaFacturasCompletadas {
  const totalAbonado = facturas.reduce(function (suma, factura) {
    return suma + factura.totalAbonado;
  }, 0);
  return { facturas, total, pagina, porPagina: 20, totalPaginas, resumen: { totalAbonado } };
}

function normalizar(texto: string | null): string {
  return (texto ?? '').replace(/\s+/g, ' ').trim();
}

function pestana(nombre: 'Pendientes' | 'Completadas') {
  return screen.getByRole('tab', { name: nombre });
}

function campoBusqueda() {
  return screen.getByLabelText('Buscar por cliente o teléfono');
}

async function abrir() {
  const usuario = userEvent.setup();
  renderizarComo(DISTRIBUIDOR, '/cobros');
  await screen.findByRole('listitem', { name: 'Factura #31' });
  return usuario;
}

describe('PaginaCobros: facturas completadas', function () {
  beforeEach(function () {
    vi.mocked(listarTransferenciasEnRevision).mockReset();
    vi.mocked(listarTransferenciasEnRevision).mockResolvedValue({ pagos: [] });
    vi.mocked(listarEfectivoEnRevision).mockReset();
    vi.mocked(listarEfectivoEnRevision).mockResolvedValue({ pagos: [] });
    pendientesSimulado.mockReset();
    pendientesSimulado.mockResolvedValue(PAGINA_PENDIENTE);
    completadasSimulado.mockReset();
    completadasSimulado.mockResolvedValue(
      paginaCompletadas([completada(12, 'Panadería Sol'), completada(11, 'Tienda Norte')]),
    );
  });

  it('empieza en Pendientes y al elegir Completadas consulta su endpoint y muestra tarjetas sin acciones de cobro', async function () {
    const usuario = await abrir();
    expect(pestana('Pendientes')).toHaveAttribute('aria-selected', 'true');
    expect(completadasSimulado).not.toHaveBeenCalled();

    await usuario.click(pestana('Completadas'));

    const lista = await screen.findByRole('list', { name: 'Facturas completadas' });
    expect(pestana('Completadas')).toHaveAttribute('aria-selected', 'true');
    expect(completadasSimulado).toHaveBeenCalledWith({ pagina: 1 });
    expect(screen.getByRole('tabpanel', { name: 'Completadas' })).toContainElement(lista);
    expect(screen.queryByRole('list', { name: 'Facturas por cobrar' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Resumen de facturas por cobrar')).not.toBeInTheDocument();
    const tarjeta = within(lista).getByRole('listitem', { name: 'Factura #12' });
    expect(normalizar(tarjeta.textContent)).toBe(
      normalizar(
        `Factura #12Panadería SolPedidoPedido #112Fecha${formatearFecha('2026-11-01T15:00:00.000Z')}Total$ 50.000,5Abonado$ 50.000,5`,
      ),
    );
    expect(within(lista).queryAllByRole('button')).toEqual([]);
    expect(screen.queryByRole('button', { name: /Registrar abono o pago/ })).toBeNull();

    await usuario.click(pestana('Pendientes'));

    expect(await screen.findByRole('list', { name: 'Facturas por cobrar' })).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Facturas completadas' })).not.toBeInTheDocument();
  });

  it('conserva la búsqueda al cambiar de pestaña y la usa con la paginación de Completadas', async function () {
    const usuario = await abrir();
    completadasSimulado
      .mockResolvedValueOnce(paginaCompletadas([completada(12, 'Tienda Sol')], 1, 2, 2))
      .mockResolvedValueOnce(paginaCompletadas([completada(11, 'Tienda Sol')], 2, 2, 2));
    await usuario.click(campoBusqueda());
    await usuario.paste('  sol  ');
    await waitFor(function () {
      expect(pendientesSimulado).toHaveBeenLastCalledWith({ pagina: 1, busqueda: 'sol' });
    });

    await usuario.click(pestana('Completadas'));

    await screen.findByRole('listitem', { name: 'Factura #12' });
    expect(campoBusqueda()).toHaveValue('  sol  ');
    expect(screen.getAllByLabelText('Buscar por cliente o teléfono')).toHaveLength(1);
    expect(screen.getByRole('tabpanel', { name: 'Completadas' })).toContainElement(campoBusqueda());
    expect(completadasSimulado).toHaveBeenCalledWith({ pagina: 1, busqueda: 'sol' });
    expect(screen.getByText('2 facturas completadas')).toBeInTheDocument();

    await usuario.click(screen.getByRole('button', { name: 'Cargar más' }));

    await screen.findByRole('listitem', { name: 'Factura #11' });
    expect(completadasSimulado).toHaveBeenLastCalledWith({ pagina: 2, busqueda: 'sol' });
    expect(screen.queryByRole('button', { name: 'Cargar más' })).not.toBeInTheDocument();
    const llamadasPendientes = pendientesSimulado.mock.calls.length;

    await usuario.click(pestana('Pendientes'));

    expect(await screen.findByRole('listitem', { name: 'Factura #31' })).toBeInTheDocument();
    expect(campoBusqueda()).toHaveValue('  sol  ');
    expect(
      pendientesSimulado.mock.calls.slice(llamadasPendientes).every(function ([filtro]) {
        return filtro?.busqueda === 'sol';
      }),
    ).toBe(true);
  });

  it('muestra una lista vacía propia, con o sin búsqueda', async function () {
    completadasSimulado.mockResolvedValue(paginaCompletadas([]));
    const usuario = await abrir();

    await usuario.click(pestana('Completadas'));

    expect(await screen.findByText('Aún no hay facturas completadas')).toBeInTheDocument();

    await usuario.click(campoBusqueda());
    await usuario.paste('nadie');

    expect(
      await screen.findByText('Ninguna factura completada coincide con “nadie”'),
    ).toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Limpiar búsqueda' }));
    expect(campoBusqueda()).toHaveValue('');
    expect(await screen.findByText('Aún no hay facturas completadas')).toBeInTheDocument();
  });

  describe('resumen', function () {
    function metricas() {
      return within(screen.getByLabelText('Resumen de facturas completadas'))
        .getAllByRole('term')
        .map(function (termino) {
          return [termino.textContent, normalizar(termino.nextElementSibling?.textContent ?? null)];
        });
    }

    function conResumen(
      facturas: FacturaCompletada[],
      total: number,
      totalAbonado: number,
      pagina = 1,
      totalPaginas = 1,
    ): PaginaFacturasCompletadas {
      return {
        ...paginaCompletadas(facturas, pagina, totalPaginas, total),
        resumen: { totalAbonado },
      };
    }

    it('usa total y resumen del servidor, no las facturas visibles, y conserva el más reciente al cargar más', async function () {
      completadasSimulado
        .mockResolvedValueOnce(
          conResumen(
            [completada(12, 'Panadería Sol'), completada(11, 'Tienda Norte')],
            57,
            987654.32,
            1,
            2,
          ),
        )
        .mockResolvedValueOnce(conResumen([completada(10, 'Tienda Sur')], 58, 1000000.01, 2, 2));
      const usuario = await abrir();

      await usuario.click(pestana('Completadas'));

      await screen.findByLabelText('Resumen de facturas completadas');
      expect(metricas()).toEqual([
        ['Facturas completadas', '57'],
        ['Total abonado', '$ 987.654,32'],
      ]);

      await usuario.click(screen.getByRole('button', { name: 'Cargar más' }));
      await screen.findByRole('listitem', { name: 'Factura #10' });

      expect(metricas()).toEqual([
        ['Facturas completadas', '58'],
        ['Total abonado', '$ 1.000.000,01'],
      ]);
    });

    it('sigue la búsqueda y mientras llega no muestra cifras de la búsqueda anterior', async function () {
      let resolver: (pagina: PaginaFacturasCompletadas) => void = function () {};
      completadasSimulado.mockImplementation(function (filtro) {
        if (filtro?.busqueda === 'sol') {
          return new Promise(function (resolucion) {
            resolver = resolucion;
          });
        }
        return Promise.resolve(conResumen([completada(12, 'Panadería Sol')], 9, 450000));
      });
      const usuario = await abrir();
      await usuario.click(pestana('Completadas'));
      await screen.findByLabelText('Resumen de facturas completadas');
      expect(metricas()[0]).toEqual(['Facturas completadas', '9']);

      await usuario.click(campoBusqueda());
      await usuario.paste('sol');

      expect(await screen.findByText('Cargando facturas completadas…')).toBeInTheDocument();
      expect(screen.queryByLabelText('Resumen de facturas completadas')).not.toBeInTheDocument();
      expect(campoBusqueda()).toHaveValue('sol');
      resolver(conResumen([completada(12, 'Panadería Sol')], 1, 50000.5));

      await waitFor(function () {
        expect(metricas()).toEqual([
          ['Facturas completadas', '1'],
          ['Total abonado', '$ 50.000,5'],
        ]);
      });
      expect(completadasSimulado).toHaveBeenLastCalledWith({ pagina: 1, busqueda: 'sol' });
    });

    it('con la lista vacía muestra 0 facturas y $ 0', async function () {
      completadasSimulado.mockResolvedValue(conResumen([], 0, 0));
      const usuario = await abrir();

      await usuario.click(pestana('Completadas'));

      expect(await screen.findByText('Aún no hay facturas completadas')).toBeInTheDocument();
      expect(metricas()).toEqual([
        ['Facturas completadas', '0'],
        ['Total abonado', '$ 0'],
      ]);
    });
  });
});
