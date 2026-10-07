import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { listarProductos, obtenerProducto } from '../../api/inventario';
import { aResumen, ESCOBA, TOALLA } from '../../pruebas/inventario';
import { BuscadorVariantes } from './BuscadorVariantes';

vi.mock('../../api/inventario', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/inventario')>();
  return { ...original, listarProductos: vi.fn(), obtenerProducto: vi.fn() };
});

const listarProductosSimulado = vi.mocked(listarProductos);
const obtenerProductoSimulado = vi.mocked(obtenerProducto);

function renderizar() {
  const alElegir = vi.fn();
  const clienteConsultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={clienteConsultas}>
      <BuscadorVariantes alElegir={alElegir} />
    </QueryClientProvider>,
  );
  return alElegir;
}

describe('BuscadorVariantes', function () {
  beforeEach(function () {
    listarProductosSimulado.mockReset();
    obtenerProductoSimulado.mockReset();
    listarProductosSimulado.mockResolvedValue([aResumen(ESCOBA), aResumen(TOALLA)]);
    obtenerProductoSimulado.mockImplementation(function (id) {
      return Promise.resolve(id === ESCOBA.id ? ESCOBA : TOALLA);
    });
  });

  afterEach(function () {
    vi.useRealTimers();
  });

  it('busca productos activos solo después de la espera y anuncia los resultados', async function () {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderizar();

    await usuario.type(screen.getByLabelText('Agregar producto'), 'esc');
    expect(listarProductosSimulado).not.toHaveBeenCalled();

    await act(async function () {
      await vi.advanceTimersByTimeAsync(300);
    });

    await waitFor(function () {
      expect(listarProductosSimulado).toHaveBeenCalledWith({ busqueda: 'esc', activo: true });
    });
    expect(await screen.findByText('2 resultados')).toBeInTheDocument();
    expect(listarProductosSimulado).toHaveBeenCalledTimes(1);
  });

  it('al elegir un producto sin variantes entrega su variante única, limpia y devuelve el foco', async function () {
    const usuario = userEvent.setup();
    const alElegir = renderizar();
    const campo = screen.getByLabelText('Agregar producto');

    await usuario.type(campo, 'esc');
    await usuario.click(await screen.findByRole('button', { name: /Escoba plástica/ }));

    await waitFor(function () {
      expect(alElegir).toHaveBeenCalledWith({
        varianteId: 1,
        producto: { id: 1, codigo: 'P-001', nombre: 'Escoba plástica' },
        variante: null,
        stockActual: 40,
        costoPromedio: 6500,
      });
    });
    expect(campo).toHaveValue('');
    expect(campo).toHaveFocus();
  });

  it('con variantes pide elegir una de las activas', async function () {
    const usuario = userEvent.setup();
    const alElegir = renderizar();

    await usuario.type(screen.getByLabelText('Agregar producto'), 'toa');
    await usuario.click(await screen.findByRole('button', { name: /Toalla de baño/ }));

    const lista = await screen.findByRole('list', { name: 'Variantes de Toalla de baño' });
    expect(lista).toHaveTextContent('Blanca');
    expect(lista).toHaveTextContent('Azul');
    expect(lista).not.toHaveTextContent('Gris');
    expect(alElegir).not.toHaveBeenCalled();

    await usuario.click(screen.getByRole('button', { name: /Azul/ }));

    expect(alElegir).toHaveBeenCalledWith(
      expect.objectContaining({ varianteId: 8, variante: 'Azul', stockActual: 2 }),
    );
    expect(screen.getByLabelText('Agregar producto')).toHaveFocus();
  });
});
