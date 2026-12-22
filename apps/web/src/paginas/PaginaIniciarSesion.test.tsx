import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { PaginaIniciarSesion } from './PaginaIniciarSesion';

vi.mock('../sesion/useSesion', function () {
  return {
    useSesion: function () {
      return {
        usuario: null,
        cargando: false,
        iniciarSesionCentral: vi.fn(),
        ingresoMfa: null,
      };
    },
  };
});

vi.mock('../componentes/cuentas/EntrarConGoogle', function () {
  return {
    EntrarConGoogle: function () {
      return null;
    },
  };
});

function renderizar() {
  const router = createMemoryRouter([{ path: '/iniciar-sesion', Component: PaginaIniciarSesion }], {
    initialEntries: ['/iniciar-sesion?destino=%2Fplataforma'],
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

describe('PaginaIniciarSesion', function () {
  it('muestra en la ruta única el formulario para empresas y operadores', async function () {
    renderizar();

    expect(await screen.findByLabelText('Usuario de empresa o correo de operador')).toHaveAttribute(
      'placeholder',
      'usuario@empresa',
    );
    expect(screen.queryByLabelText('Código de empresa')).not.toBeInTheDocument();
  });
});
