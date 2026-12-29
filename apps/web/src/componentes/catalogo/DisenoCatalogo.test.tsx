import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { obtenerConfiguracionPublica } from '../../api/configuracion';
import { ProveedorCarrito } from '../../carrito/ProveedorCarrito';
import { crearSesion } from '../../pruebas/sesion';
import { ContextoSesion } from '../../sesion/contexto';
import { DisenoCatalogo } from './DisenoCatalogo';

vi.mock('../../api/configuracion', { spy: true });

async function enlaceCon(entradaCentral: string): Promise<HTMLElement> {
  vi.mocked(obtenerConfiguracionPublica).mockResolvedValue({
    whatsappBodega: null,
    comprasDisponibles: true,
    compraCentral: 'disponible',
    entradaCentral,
  });
  const enrutador = createMemoryRouter([{ path: '/catalogo', Component: DisenoCatalogo }], {
    initialEntries: ['/catalogo'],
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ContextoSesion value={crearSesion()}>
        <ProveedorCarrito>
          <RouterProvider router={enrutador} />
        </ProveedorCarrito>
      </ContextoSesion>
    </QueryClientProvider>,
  );
  return screen.findByRole('link', { name: 'Iniciar sesión' });
}

describe('«Iniciar sesión» del catálogo', function () {
  it('desde la tienda lleva al dominio central con la empresa', async function () {
    const url = 'https://app.prueba.test/iniciar-sesion?empresa=supertoys';
    const enlace = await enlaceCon(url);

    await vi.waitFor(function () {
      expect(screen.getByRole('link', { name: 'Iniciar sesión' })).toHaveAttribute('href', url);
    });
    expect(enlace).toBeDefined();
  });

  it('en el mismo origen usa la ruta con la empresa', async function () {
    await enlaceCon(`${window.location.origin}/iniciar-sesion?empresa=supertoys`);

    await vi.waitFor(function () {
      expect(screen.getByRole('link', { name: 'Iniciar sesión' })).toHaveAttribute(
        'href',
        '/iniciar-sesion?empresa=supertoys',
      );
    });
  });
});
