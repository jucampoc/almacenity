import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { UsuarioSesion } from '@almacenity/tipos';
import { listarAlertas, listarCategorias, obtenerResumenAlertas } from '../../api/inventario';
import { rutas } from '../../rutas/enrutador';
import { crearSesion } from '../../pruebas/sesion';
import { ContextoSesion } from '../../sesion/contexto';

vi.mock('../../api/inventario', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/inventario')>();
  return {
    ...original,
    obtenerResumenAlertas: vi.fn(),
    listarAlertas: vi.fn(),
    listarCategorias: vi.fn(),
  };
});

const obtenerResumenSimulado = vi.mocked(obtenerResumenAlertas);
const ENCARGADA: UsuarioSesion = { id: 2, nombre: 'Encargada', rol: 'encargada' };

function renderizar(usuario: UsuarioSesion, ruta = '/') {
  const clienteConsultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const enrutador = createMemoryRouter(rutas, { initialEntries: [ruta] });
  render(
    <QueryClientProvider client={clienteConsultas}>
      <ContextoSesion value={crearSesion({ usuario })}>
        <RouterProvider router={enrutador} />
      </ContextoSesion>
    </QueryClientProvider>,
  );
}

function enlacesAlertas() {
  return screen.getAllByRole('link', { name: /^Alertas de stock/ });
}

describe('Contador de alertas en el menú', function () {
  beforeEach(function () {
    obtenerResumenSimulado.mockReset();
    vi.mocked(listarAlertas).mockResolvedValue([]);
    vi.mocked(listarCategorias).mockResolvedValue([]);
  });

  it('muestra el total en el menú y en el acceso rápido del inicio con texto accesible', async function () {
    obtenerResumenSimulado.mockResolvedValue({ total: 2, agotadas: 1 });
    renderizar(ENCARGADA);

    expect(await screen.findAllByText(', 2 alertas de stock')).toHaveLength(3);
    const enlaces = enlacesAlertas();
    expect(enlaces).toHaveLength(2);
    for (const enlace of enlaces) {
      expect(enlace).toHaveAccessibleName('Alertas de stock, 2 alertas de stock');
      expect(within(enlace).getByText('2')).toHaveAttribute('aria-hidden', 'true');
    }
    expect(obtenerResumenSimulado).toHaveBeenCalledTimes(1);
  });

  it('una sola alerta usa el singular', async function () {
    obtenerResumenSimulado.mockResolvedValue({ total: 1, agotadas: 0 });
    renderizar(ENCARGADA);

    expect((await screen.findAllByText(', 1 alerta de stock')).length).toBeGreaterThan(0);
  });

  it('se oculta cuando el total es 0', async function () {
    obtenerResumenSimulado.mockResolvedValue({ total: 0, agotadas: 0 });
    renderizar(ENCARGADA);

    await screen.findByRole('heading', { name: 'Hola, Encargada' });
    await vi.waitFor(function () {
      expect(obtenerResumenSimulado).toHaveBeenCalled();
    });
    for (const enlace of enlacesAlertas()) {
      expect(enlace).toHaveAccessibleName('Alertas de stock');
    }
  });

  it('muestra 99+ cuando pasa de 99', async function () {
    obtenerResumenSimulado.mockResolvedValue({ total: 150, agotadas: 20 });
    renderizar(ENCARGADA);

    expect((await screen.findAllByText('99+')).length).toBe(3);
    expect(screen.getAllByText(', 150 alertas de stock')).toHaveLength(3);
  });

  it('no se consulta para un rol que no ve la sección', async function () {
    renderizar({ id: 3, nombre: 'Empacador', rol: 'empacador' });

    await screen.findByRole('heading', { name: 'Hola, Empacador' });
    expect(screen.queryByRole('link', { name: /^Alertas de stock/ })).not.toBeInTheDocument();
    expect(obtenerResumenSimulado).not.toHaveBeenCalled();
  });

  it('la consulta se refresca cada 60 segundos', async function () {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    obtenerResumenSimulado.mockResolvedValue({ total: 2, agotadas: 0 });
    renderizar(ENCARGADA);
    await screen.findAllByText(', 2 alertas de stock');
    obtenerResumenSimulado.mockResolvedValue({ total: 5, agotadas: 0 });

    await vi.advanceTimersByTimeAsync(60_000);

    expect((await screen.findAllByText(', 5 alertas de stock')).length).toBe(3);
    vi.useRealTimers();
  });
});
