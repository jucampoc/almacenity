import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { PERMISOS, type PerfilUsuario, type UsuarioSesion } from '@almacenity/tipos';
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

function renderizar(usuario: UsuarioSesion | PerfilUsuario, ruta: string) {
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

describe('Navegación por permisos', function () {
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

  it.each(['/categorias', '/ubicaciones', '/movimientos', '/pedidos/nuevo'])(
    'el dueño que entra directo a %s termina en /sin-permiso',
    async function (ruta) {
      const enrutador = renderizar({ id: 1, nombre: 'Dueño', rol: 'dueno' }, ruta);

      expect(await screen.findByRole('heading', { name: 'Sin permiso' })).toBeInTheDocument();
      expect(enrutador.state.location.pathname).toBe('/sin-permiso');
    },
  );

  it('el inicio del dueño no muestra Categorías, Ubicaciones ni Entradas y salidas', async function () {
    renderizar({ id: 1, nombre: 'Dueño', rol: 'dueno' }, '/');

    expect(await screen.findByRole('heading', { name: 'Hola, Dueño' })).toBeInTheDocument();
    for (const nombre of ['Categorías', 'Ubicaciones', 'Entradas y salidas', 'Mis pedidos']) {
      expect(screen.queryByRole('link', { name: nombre })).not.toBeInTheDocument();
    }
    expect(screen.getAllByRole('link', { name: 'Usuarios' }).length).toBeGreaterThan(0);
  });

  it('un dueño con categorias.gestionar concedido ve el acceso y abre Categorías', async function () {
    const enrutador = renderizar(
      {
        id: 1,
        nombre: 'Dueño',
        rol: 'dueno',
        permisos: ['usuarios.gestionar', 'productos.ver', 'categorias.gestionar'],
      },
      '/categorias',
    );

    expect(await screen.findByRole('heading', { name: 'Categorías' })).toBeInTheDocument();
    expect(enrutador.state.location.pathname).toBe('/categorias');
    expect(screen.getAllByRole('link', { name: 'Categorías' }).length).toBeGreaterThan(0);
  });

  it('un empacador con usuarios.gestionar concedido ve Usuarios en el inicio', async function () {
    renderizar(
      {
        id: 3,
        nombre: 'Empacador',
        rol: 'empacador',
        permisos: [
          'productos.ver',
          'ubicaciones.gestionar',
          'empaque.gestionar',
          'usuarios.gestionar',
        ],
      },
      '/',
    );

    expect(await screen.findByRole('heading', { name: 'Hola, Empacador' })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Usuarios' }).length).toBeGreaterThan(0);
  });

  it.each([
    ['el desarrollador', { id: 7, nombre: 'Desarrollador', rol: 'desarrollador' as const }],
    [
      'una encargada con todos los permisos',
      { id: 2, nombre: 'Encargada', rol: 'encargada' as const, permisos: [...PERMISOS] },
    ],
  ])('%s no accede a Mis pedidos', async function (_caso, usuario) {
    const enrutador = renderizar(usuario, '/mis-pedidos');

    expect(await screen.findByRole('heading', { name: 'Sin permiso' })).toBeInTheDocument();
    expect(enrutador.state.location.pathname).toBe('/sin-permiso');
    expect(screen.queryByRole('link', { name: 'Mis pedidos' })).not.toBeInTheDocument();
  });

  it('el dueño entra a la ficha de un producto y ve su historial de movimientos', async function () {
    const enrutador = renderizar({ id: 1, nombre: 'Dueño', rol: 'dueno' }, '/productos/1');

    expect(await screen.findByRole('heading', { name: 'Escoba plástica' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Ver historial de movimientos' }),
    ).toBeInTheDocument();
    expect(enrutador.state.location.pathname).toBe('/productos/1');
  });

  it('el empacador abre la lista y la ficha de productos en solo lectura', async function () {
    const enrutador = renderizar({ id: 3, nombre: 'Empacador', rol: 'empacador' }, '/productos/1');

    expect(await screen.findByRole('heading', { name: 'Escoba plástica' })).toBeInTheDocument();
    expect(enrutador.state.location.pathname).toBe('/productos/1');
    expect(screen.queryByRole('button', { name: 'Guardar cambios' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Productos' }).length).toBeGreaterThan(0);
  });

  it('el empacador que entra a /productos/nuevo termina en /sin-permiso', async function () {
    const enrutador = renderizar(
      { id: 3, nombre: 'Empacador', rol: 'empacador' },
      '/productos/nuevo',
    );

    expect(await screen.findByRole('heading', { name: 'Sin permiso' })).toBeInTheDocument();
    expect(enrutador.state.location.pathname).toBe('/sin-permiso');
  });
});
