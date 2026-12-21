import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { RedireccionInicioSesion } from '../rutas/RedireccionInicioSesion';

describe('redirección de /verificacion-en-dos-pasos', function () {
  it('conserva query, destino e información de navegación', async function () {
    const router = createMemoryRouter(
      [
        { path: '/verificacion-en-dos-pasos', Component: RedireccionInicioSesion },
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
            pathname: '/verificacion-en-dos-pasos',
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
