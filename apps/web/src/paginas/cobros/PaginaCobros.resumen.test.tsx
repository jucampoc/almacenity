import type {
  FacturaPorCobrarListada,
  PaginaFacturasPorCobrar,
  ResumenFacturasPorCobrar,
  UsuarioSesion,
} from '@almacenity/tipos';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ErrorApi } from '../../api/cliente';
import {
  listarEfectivoEnRevision,
  listarFacturasPorCobrar,
  listarTransferenciasEnRevision,
} from '../../api/finanzas';
import { renderizarComo } from '../../pruebas/catalogo';

vi.mock('../../api/finanzas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/finanzas')>();
  return {
    ...original,
    listarFacturasPorCobrar: vi.fn(),
    listarTransferenciasEnRevision: vi.fn(),
    listarEfectivoEnRevision: vi.fn(),
  };
});

const listarSimulado = vi.mocked(listarFacturasPorCobrar);
const DISTRIBUIDOR: UsuarioSesion = {
  id: 4,
  nombre: 'Distribuidor de prueba',
  rol: 'distribuidor',
};
const ENCARGADA: UsuarioSesion = { id: 2, nombre: 'Encargada', rol: 'encargada' };
const ETIQUETA_RESUMEN = 'Resumen de facturas por cobrar';

function crearFactura(cambios: Partial<FacturaPorCobrarListada> = {}): FacturaPorCobrarListada {
  return {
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
    ...cambios,
  };
}

function crearPagina(
  facturas: FacturaPorCobrarListada[],
  resumen: ResumenFacturasPorCobrar,
  cambios: Partial<PaginaFacturasPorCobrar> = {},
): PaginaFacturasPorCobrar {
  return {
    facturas,
    total: facturas.length,
    pagina: 1,
    porPagina: 20,
    totalPaginas: 1,
    resumen,
    ...cambios,
  };
}

function normalizar(texto: string | null): string {
  return (texto ?? '').replace(/\s+/g, ' ').trim();
}

function resumen() {
  return screen.getByLabelText(ETIQUETA_RESUMEN);
}

function metricas() {
  const lista = resumen();
  return within(lista)
    .getAllByRole('term')
    .map(function (termino) {
      return [termino.textContent, normalizar(termino.nextElementSibling?.textContent ?? null)];
    });
}

async function abrir(usuario: UsuarioSesion = DISTRIBUIDOR) {
  renderizarComo(usuario, '/cobros');
  return screen.findByLabelText(ETIQUETA_RESUMEN);
}

describe('PaginaCobros: resumen de facturas por cobrar', function () {
  beforeEach(function () {
    vi.mocked(listarTransferenciasEnRevision).mockReset();
    vi.mocked(listarTransferenciasEnRevision).mockResolvedValue({ pagos: [] });
    vi.mocked(listarEfectivoEnRevision).mockReset();
    vi.mocked(listarEfectivoEnRevision).mockResolvedValue({ pagos: [] });
    listarSimulado.mockReset();
  });

  it('muestra las tres métricas del servidor encima de la lista', async function () {
    listarSimulado.mockResolvedValue(
      crearPagina(
        [crearFactura()],
        { totalPorCobrar: 1234567.89, antiguedadPromedioDias: 4.7 },
        { total: 1 },
      ),
    );

    const lista = await abrir();

    expect(metricas()).toEqual([
      ['Facturas pendientes', '1'],
      ['Total por cobrar', '$ 1.234.567,89'],
      ['Antigüedad promedio', '4,7 días'],
    ]);
    expect(
      lista.compareDocumentPosition(screen.getByRole('list', { name: 'Facturas por cobrar' })) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it.each([
    [0, '0 días'],
    [1, '1 día'],
    [12, '12 días'],
    [2.5, '2,5 días'],
  ])('expresa %s días como "%s"', async function (dias, texto) {
    listarSimulado.mockResolvedValue(
      crearPagina([crearFactura()], { totalPorCobrar: 80000, antiguedadPromedioDias: dias }),
    );

    await abrir();

    expect(metricas()[2]).toEqual(['Antigüedad promedio', texto]);
  });

  it('con antigüedad nula indica que no hay datos suficientes y no muestra días', async function () {
    listarSimulado.mockResolvedValue(
      crearPagina([crearFactura()], { totalPorCobrar: 80000, antiguedadPromedioDias: null }),
    );

    await abrir();

    expect(metricas()[2]).toEqual(['Antigüedad promedio', 'Sin datos suficientes']);
    expect(resumen()).not.toHaveTextContent(/día/);
  });

  it('con la lista vacía muestra 0 facturas, $ 0 y sin datos de antigüedad, junto al estado vacío', async function () {
    listarSimulado.mockResolvedValue(
      crearPagina([], { totalPorCobrar: 0, antiguedadPromedioDias: null }, { totalPaginas: 0 }),
    );

    await abrir();

    expect(metricas()).toEqual([
      ['Facturas pendientes', '0'],
      ['Total por cobrar', '$ 0'],
      ['Antigüedad promedio', 'Sin datos suficientes'],
    ]);
    expect(screen.getByText('No tienes facturas por cobrar')).toBeInTheDocument();
  });

  it('usa el resumen del servidor y no lo deriva de las facturas de la página visible', async function () {
    listarSimulado.mockResolvedValue(
      crearPagina(
        [crearFactura({ numero: 31, saldo: 80000 }), crearFactura({ numero: 32, saldo: 5000 })],
        { totalPorCobrar: 987654.32, antiguedadPromedioDias: 15.3 },
        { total: 57, totalPaginas: 29, porPagina: 2 },
      ),
    );

    await abrir();

    expect(screen.getAllByRole('listitem', { name: /^Factura #/ })).toHaveLength(2);
    expect(metricas()).toEqual([
      ['Facturas pendientes', '57'],
      ['Total por cobrar', '$ 987.654,32'],
      ['Antigüedad promedio', '15,3 días'],
    ]);
  });

  it('al cargar más páginas toma el resumen de la respuesta más reciente, sin sumar páginas', async function () {
    const usuario = userEvent.setup();
    listarSimulado
      .mockResolvedValueOnce(
        crearPagina(
          [crearFactura({ numero: 31 })],
          { totalPorCobrar: 160000, antiguedadPromedioDias: 2 },
          { total: 2, totalPaginas: 2 },
        ),
      )
      .mockResolvedValueOnce(
        crearPagina(
          [crearFactura({ numero: 32 })],
          { totalPorCobrar: 170000.5, antiguedadPromedioDias: 2.5 },
          { total: 2, pagina: 2, totalPaginas: 2 },
        ),
      );
    await abrir();
    expect(metricas()[1]).toEqual(['Total por cobrar', '$ 160.000']);

    await usuario.click(screen.getByRole('button', { name: 'Cargar más' }));
    await screen.findByRole('listitem', { name: 'Factura #32' });

    expect(metricas()).toEqual([
      ['Facturas pendientes', '2'],
      ['Total por cobrar', '$ 170.000,5'],
      ['Antigüedad promedio', '2,5 días'],
    ]);
  });

  it('durante la carga inicial no muestra métricas', async function () {
    let resolver: (pagina: PaginaFacturasPorCobrar) => void = function () {};
    listarSimulado.mockReturnValue(
      new Promise(function (resolucion) {
        resolver = resolucion;
      }),
    );
    renderizarComo(DISTRIBUIDOR, '/cobros');

    expect(await screen.findByText('Cargando cobros…')).toBeInTheDocument();
    expect(screen.queryByLabelText(ETIQUETA_RESUMEN)).not.toBeInTheDocument();
    expect(screen.queryByText('Facturas pendientes')).not.toBeInTheDocument();

    resolver(crearPagina([crearFactura()], { totalPorCobrar: 80000, antiguedadPromedioDias: 1 }));

    expect(await screen.findByLabelText(ETIQUETA_RESUMEN)).toBeInTheDocument();
  });

  it('si la carga inicial falla no muestra métricas', async function () {
    listarSimulado.mockRejectedValue(new ErrorApi(500, ['Falló la consulta']));
    renderizarComo(DISTRIBUIDOR, '/cobros');

    expect(await screen.findByRole('alert')).toHaveTextContent('Falló la consulta');
    expect(screen.queryByLabelText(ETIQUETA_RESUMEN)).not.toBeInTheDocument();
  });

  it('la vista de solo consulta también muestra el resumen global', async function () {
    listarSimulado.mockResolvedValue(
      crearPagina(
        [crearFactura()],
        { totalPorCobrar: 450000, antiguedadPromedioDias: 9.2 },
        { total: 12 },
      ),
    );

    await abrir(ENCARGADA);

    expect(metricas()).toEqual([
      ['Facturas pendientes', '12'],
      ['Total por cobrar', '$ 450.000'],
      ['Antigüedad promedio', '9,2 días'],
    ]);
    expect(
      within(screen.getByRole('listitem', { name: 'Factura #31' })).queryByRole('button'),
    ).not.toBeInTheDocument();
  });

  it('las tarjetas usan dos columnas en celular y tres cuando hay espacio', async function () {
    listarSimulado.mockResolvedValue(
      crearPagina([crearFactura()], { totalPorCobrar: 80000, antiguedadPromedioDias: 1 }),
    );

    const lista = await abrir();

    expect(lista.className).toContain('grid-cols-2');
    expect(lista.className).toContain('@3xl:grid-cols-3');
    const tarjetas = Array.from(lista.children) as HTMLElement[];
    expect(tarjetas).toHaveLength(3);
    expect(tarjetas[2].className).toContain('col-span-2');
    expect(tarjetas[2].className).toContain('@3xl:col-span-1');
  });
});
