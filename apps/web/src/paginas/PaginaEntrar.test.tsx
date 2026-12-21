import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { RedireccionInicioSesion } from '../rutas/RedireccionInicioSesion';

describe('redirección de /entrar', function () {
  it('conserva query, destino e información de navegación', async function () {
    const router = createMemoryRouter(
      [
        { path: '/entrar', Component: RedireccionInicioSesion },
        {
          path: '/iniciar-sesion',
          Component: function () {
            return <p>Acceso único</p>;
          },
        },
      ],
      {
        initialEntries: [
          {
            pathname: '/entrar',
            search: '?empresa=central',
            hash: '#facturas',
            state: { origen: '/pedidos' },
          },
        ],
      },
    );
    render(<RouterProvider router={router} />);

    expect(await screen.findByText('Acceso único')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/iniciar-sesion');
    expect(router.state.location.search).toBe('?empresa=central');
    expect(router.state.location.hash).toBe('#facturas');
    expect(router.state.location.state).toEqual({ origen: '/pedidos' });
  });
});
