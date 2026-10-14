import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { UsuarioSesion } from '@almacenity/tipos';
import { crearSesion } from '../pruebas/sesion';
import { ContextoSesion } from '../sesion/contexto';
import { listarCategorias, obtenerProducto, obtenerResumenAlertas } from '../api/inventario';
import { crearCategoriaDePrueba, ESCOBA } from '../pruebas/inventario';
import { rutas } from './enrutador';

vi.mock('../api/inventario', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../api/inventario')>();
  return {
    ...original,
    obtenerResumenAlertas: vi.fn(),
    obtenerProducto: vi.fn(),
    listarCategorias: vi.fn(),
  };
});

vi.mocked(obtenerResumenAlertas).mockResolvedValue({ total: 0, agotadas: 0 });
vi.mocked(obtenerProducto).mockResolvedValue(ESCOBA);
vi.mocked(listarCategorias).mockResolvedValue([crearCategoriaDePrueba(1, 'Aseo')]);

function renderizar(usuario: UsuarioSesion, ruta: string) {
  const enrutador = createMemoryRouter(rutas, { initialEntries: [ruta] });
  const clienteConsultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={clienteConsultas}>
      <ContextoSesion value={crearSesion({ usuario })}>
        <RouterProvider router={enrutador} />
      </ContextoSesion>
    </QueryClientProvider>,
  );
  return enrutador;
}

describe('Navegación por rol', function () {
  it('un empacador que entra a /reportes termina en /sin-permiso', async function () {
    const enrutador = renderizar({ id: 3, nombre: 'Empacador', rol: 'empacador' }, '/reportes');

    expect(await screen.findByRole('heading', { name: 'Sin permiso' })).toBeInTheDocument();
    expect(enrutador.state.location.pathname).toBe('/sin-permiso');
  });

  it('el dueño entra a /reportes', async function () {
    const enrutador = renderizar({ id: 1, nombre: 'Dueño', rol: 'dueno' }, '/reportes');

    expect(
      await screen.findByRole('heading', { name: 'Reportes: en construcción' }),
    ).toBeInTheDocument();
    expect(enrutador.state.location.pathname).toBe('/reportes');
  });

  it('el inicio muestra accesos rápidos solo a las secciones del rol', async function () {
    renderizar({ id: 5, nombre: 'Cliente', rol: 'cliente' }, '/');

    expect(await screen.findByRole('heading', { name: 'Hola, Cliente' })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Catálogo' })).toHaveLength(3);
    expect(screen.queryByRole('link', { name: 'Reportes' })).not.toBeInTheDocument();
  });

  it('el dueño entra a la ficha de un producto y ve su historial de movimientos', async function () {
    const enrutador = renderizar({ id: 1, nombre: 'Dueño', rol: 'dueno' }, '/productos/1');

    expect(await screen.findByRole('heading', { name: 'Escoba plástica' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Ver historial de movimientos' }),
    ).toBeInTheDocument();
    expect(enrutador.state.location.pathname).toBe('/productos/1');
  });

  it('el empacador que entra a la ficha de un producto termina en /sin-permiso', async function () {
    const enrutador = renderizar({ id: 3, nombre: 'Empacador', rol: 'empacador' }, '/productos/1');

    expect(await screen.findByRole('heading', { name: 'Sin permiso' })).toBeInTheDocument();
    expect(enrutador.state.location.pathname).toBe('/sin-permiso');
  });
});
