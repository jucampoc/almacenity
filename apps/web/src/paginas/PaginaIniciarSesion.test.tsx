import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { obtenerAccesoDelHost, obtenerConfiguracionPublica } from '../api/configuracion';
import { ErrorApi } from '../api/cliente';
import { obtenerSesionOperador } from '../api/soporte';
import { PaginaIniciarSesion } from './PaginaIniciarSesion';

vi.mock('../api/configuracion', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../api/configuracion')>();
  return { ...original, obtenerAccesoDelHost: vi.fn() };
});

vi.mock('../api/soporte', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../api/soporte')>();
  return { ...original, obtenerSesionOperador: vi.fn() };
});

function renderizar() {
  const router = createMemoryRouter(
    [{ path: '/iniciar-sesion', Component: PaginaIniciarSesion }],
    { initialEntries: ['/iniciar-sesion?destino=%2Fplataforma'] },
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

describe('PaginaIniciarSesion', function () {
  it('muestra el acceso de cuentas de empresa en el host central', async function () {
    vi.mocked(obtenerAccesoDelHost).mockResolvedValue({ ambito: 'central' });
    vi.mocked(obtenerConfiguracionPublica).mockResolvedValue({
      whatsappBodega: null,
      comprasDisponibles: true,
      compraCentral: 'no_configurada',
    });
    renderizar();

    expect(await screen.findByLabelText('Código de empresa')).toBeInTheDocument();
    expect(screen.getByLabelText('Código de empresa')).not.toBeRequired();
    expect(screen.getByLabelText('Usuario de empresa o correo')).toHaveAttribute(
      'placeholder',
      'sofia@supertoys',
    );
  });

  it('muestra el acceso de operador en el host de plataforma', async function () {
    vi.mocked(obtenerAccesoDelHost).mockResolvedValue({ ambito: 'plataforma' });
    vi.mocked(obtenerSesionOperador).mockRejectedValue(new ErrorApi(401, ['Sin sesión']));
    renderizar();

    expect(await screen.findByLabelText('Correo')).toBeInTheDocument();
    expect(screen.getByLabelText('Contraseña')).toBeInTheDocument();
  });

  it('no ofrece formulario de inicio en un host sin ámbito de acceso', async function () {
    vi.mocked(obtenerAccesoDelHost).mockResolvedValue({ ambito: 'otro' });
    renderizar();

    expect(await screen.findByText(/no se puede iniciar sesión/i)).toBeInTheDocument();
  });

  afterEach(function () {
    vi.mocked(obtenerAccesoDelHost).mockReset();
    vi.mocked(obtenerConfiguracionPublica).mockReset();
    vi.mocked(obtenerSesionOperador).mockReset();
  });
});
