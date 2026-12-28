import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { PERMISOS, type PerfilUsuario, type Permiso } from '@almacenity/tipos';
import { listarCategoriasCatalogo } from '../api/catalogo';
import {
  obtenerReporteProductos,
  obtenerReporteUtilidad,
  obtenerReporteVentas,
} from '../api/reportes';
import { crearSesion, type UsuarioDePrueba } from '../pruebas/sesion';
import { ContextoSesion } from '../sesion/contexto';
import {
  listarCategorias,
  listarProductos,
  obtenerProducto,
  obtenerResumenAlertas,
} from '../api/inventario';
import { crearCategoriaDePrueba, ESCOBA } from '../pruebas/inventario';
import { rutas } from './enrutador';
import { SECCIONES } from './secciones';
import { consultarEstado } from '../pruebas/consultas';

vi.mock('../api/inventario', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../api/inventario')>();
  return {
    ...original,
    obtenerResumenAlertas: vi.fn(),
    obtenerProducto: vi.fn(),
    listarCategorias: vi.fn(),
    listarProductos: vi.fn(),
  };
});

vi.mock('../api/catalogo', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../api/catalogo')>();
  return { ...original, listarCategoriasCatalogo: vi.fn() };
});

vi.mock('../api/reportes', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../api/reportes')>();
  return {
    ...original,
    obtenerReporteVentas: vi.fn(),
    obtenerReporteUtilidad: vi.fn(),
    obtenerReporteProductos: vi.fn(),
  };
});

vi.mocked(listarCategoriasCatalogo).mockResolvedValue([crearCategoriaDePrueba(1, 'Aseo')]);
vi.mocked(obtenerResumenAlertas).mockResolvedValue({ total: 0, agotadas: 0 });
vi.mocked(obtenerProducto).mockResolvedValue(ESCOBA);
vi.mocked(listarCategorias).mockResolvedValue([crearCategoriaDePrueba(1, 'Aseo')]);
vi.mocked(listarProductos).mockResolvedValue([]);
vi.mocked(obtenerReporteUtilidad).mockReturnValue(new Promise(function () {}));
vi.mocked(obtenerReporteProductos).mockReturnValue(new Promise(function () {}));
vi.mocked(obtenerReporteVentas).mockResolvedValue({
  desde: '2026-11-01',
  hasta: '2026-11-18',
  cantidad: 0,
  total: 0,
  dias: [],
});

function renderizar(usuario: UsuarioDePrueba | PerfilUsuario, ruta: string) {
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
  it('registra una sola ruta de inicio de sesión', function () {
    expect(
      rutas.filter(function (ruta) {
        return ruta.path === '/iniciar-sesion';
      }),
    ).toHaveLength(1);
    expect(
      rutas.some(function (ruta) {
        return ruta.path === '/entrar';
      }),
    ).toBe(false);
    expect(
      rutas.some(function (ruta) {
        return ruta.path === '/verificacion-en-dos-pasos';
      }),
    ).toBe(false);
  });

  it('un empacador que entra a /reportes termina en /sin-permiso', async function () {
    const enrutador = renderizar(
      { id: 3, nombre: 'Empacador', rolPredeterminado: 'empacador' },
      '/reportes',
    );

    expect(await screen.findByRole('heading', { name: 'Sin permiso' })).toBeInTheDocument();
    expect(enrutador.state.location.pathname).toBe('/sin-permiso');
  });

  it('el dueño entra a /reportes', async function () {
    const enrutador = renderizar(
      { id: 1, nombre: 'Dueño', rolPredeterminado: 'dueno' },
      '/reportes',
    );

    expect(await screen.findByRole('heading', { level: 1, name: 'Reportes' })).toBeInTheDocument();
    expect(enrutador.state.location.pathname).toBe('/reportes');
  });

  it('el inicio muestra accesos rápidos solo a las secciones del rol', async function () {
    renderizar({ id: 4, nombre: 'Distribuidor', rolPredeterminado: 'distribuidor' }, '/');

    expect(await screen.findByRole('heading', { name: 'Hola, Distribuidor' })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Catálogo' })).toHaveLength(3);
    expect(screen.queryByRole('link', { name: 'Reportes' })).not.toBeInTheDocument();
  });

  it.each(['/categorias', '/movimientos', '/pedidos/nuevo'])(
    'el dueño que entra directo a %s termina en /sin-permiso',
    async function (ruta) {
      const enrutador = renderizar({ id: 1, nombre: 'Dueño', rolPredeterminado: 'dueno' }, ruta);

      expect(await screen.findByRole('heading', { name: 'Sin permiso' })).toBeInTheDocument();
      expect(enrutador.state.location.pathname).toBe('/sin-permiso');
    },
  );

  it('el inicio del dueño no muestra Categorías ni Entradas y salidas', async function () {
    renderizar({ id: 1, nombre: 'Dueño', rolPredeterminado: 'dueno' }, '/');

    expect(await screen.findByRole('heading', { name: 'Hola, Dueño' })).toBeInTheDocument();
    for (const nombre of ['Categorías', 'Entradas y salidas', 'Mis pedidos']) {
      expect(screen.queryByRole('link', { name: nombre })).not.toBeInTheDocument();
    }
    expect(screen.getAllByRole('link', { name: 'Usuarios' }).length).toBeGreaterThan(0);
  });

  it('un dueño con categorias.gestionar concedido ve el acceso y abre Categorías', async function () {
    const enrutador = renderizar(
      {
        id: 1,
        nombre: 'Dueño',
        rolPredeterminado: 'dueno',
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
        rolPredeterminado: 'empacador',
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

  it('el desarrollador llega a un inicio sin secciones comerciales y con las de su cuenta', async function () {
    renderizar({ id: 7, nombre: 'Dev', rolPredeterminado: 'desarrollador' }, '/');

    expect(await screen.findByRole('heading', { name: 'Hola, Dev' })).toBeInTheDocument();
    expect(
      screen.getByText(
        'Tu cuenta de desarrollador no tiene acceso a la información comercial de la empresa.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole('link', { name: 'Mi cuenta: Dev, Desarrollador' }).length,
    ).toBeGreaterThan(0);
    for (const seccion of SECCIONES) {
      expect(screen.queryByRole('link', { name: seccion.etiqueta })).not.toBeInTheDocument();
    }
  });

  it.each(
    SECCIONES.filter(function (seccion) {
      return !seccion.publica;
    }).flatMap(function (seccion) {
      return (seccion.paginas ?? [{}]).map(function (pagina) {
        const ruta = 'ruta' in pagina && pagina.ruta ? `/${pagina.ruta}` : '';
        return `${seccion.ruta}${ruta.replace(/:\w+/, '8')}`;
      });
    }),
  )('el desarrollador no entra a %s', async function (ruta) {
    const enrutador = renderizar(
      { id: 7, nombre: 'Dev', rolPredeterminado: 'desarrollador' },
      ruta,
    );

    expect(await screen.findByRole('heading', { name: 'Sin permiso' })).toBeInTheDocument();
    expect(enrutador.state.location.pathname).toBe('/sin-permiso');
  });

  it.each([
    [
      'el desarrollador',
      { id: 7, nombre: 'Desarrollador', rolPredeterminado: 'desarrollador' as const },
    ],
    [
      'una encargada con todos los permisos',
      {
        id: 2,
        nombre: 'Encargada',
        rolPredeterminado: 'encargada' as const,
        permisos: [...PERMISOS],
      },
    ],
  ])('%s no accede a Mis pedidos', async function (_caso, usuario) {
    const enrutador = renderizar(usuario, '/mis-pedidos');

    expect(await screen.findByRole('heading', { name: 'Sin permiso' })).toBeInTheDocument();
    expect(enrutador.state.location.pathname).toBe('/sin-permiso');
    expect(screen.queryByRole('link', { name: 'Mis pedidos' })).not.toBeInTheDocument();
  });

  it('el dueño entra a la ficha de un producto y ve su historial de movimientos', async function () {
    const enrutador = renderizar(
      { id: 1, nombre: 'Dueño', rolPredeterminado: 'dueno' },
      '/productos/1',
    );

    expect(await screen.findByRole('heading', { name: 'Escoba plástica' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Ver historial de movimientos' }),
    ).toBeInTheDocument();
    expect(enrutador.state.location.pathname).toBe('/productos/1');
  });

  it('el empacador abre la lista y la ficha de productos en solo lectura', async function () {
    const enrutador = renderizar(
      { id: 3, nombre: 'Empacador', rolPredeterminado: 'empacador' },
      '/productos/1',
    );

    expect(await screen.findByRole('heading', { name: 'Escoba plástica' })).toBeInTheDocument();
    expect(enrutador.state.location.pathname).toBe('/productos/1');
    expect(screen.queryByRole('button', { name: 'Guardar cambios' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Productos' }).length).toBeGreaterThan(0);
  });

  it('el empacador que entra a /productos/nuevo termina en /sin-permiso', async function () {
    const enrutador = renderizar(
      { id: 3, nombre: 'Empacador', rolPredeterminado: 'empacador' },
      '/productos/nuevo',
    );

    expect(await screen.findByRole('heading', { name: 'Sin permiso' })).toBeInTheDocument();
    expect(enrutador.state.location.pathname).toBe('/sin-permiso');
  });

  describe('Productos por permiso', function () {
    function conPermisos(permisos: Permiso[]): UsuarioDePrueba {
      return { id: 8, nombre: 'Usuario', rolPredeterminado: 'empacador', permisos };
    }

    async function terminaEn(ruta: string, permisos: Permiso[]) {
      const enrutador = renderizar(conPermisos(permisos), ruta);
      return { enrutador };
    }

    it('con solo productos.ver abre la lista sin el botón Nuevo producto', async function () {
      const { enrutador } = await terminaEn('/productos', ['productos.ver']);
      expect(await screen.findByRole('heading', { name: 'Productos' })).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Nuevo producto' })).not.toBeInTheDocument();
      expect(enrutador.state.location.pathname).toBe('/productos');
      expect(screen.getAllByRole('link', { name: 'Productos' })[0]).toHaveAttribute(
        'href',
        '/productos',
      );
    });

    it('con solo productos.ver abre la ficha', async function () {
      const { enrutador } = await terminaEn('/productos/1', ['productos.ver']);

      expect(await screen.findByRole('heading', { name: 'Escoba plástica' })).toBeInTheDocument();
      expect(enrutador.state.location.pathname).toBe('/productos/1');
    });

    it('con solo productos.ver la creación termina en /sin-permiso', async function () {
      const { enrutador } = await terminaEn('/productos/nuevo', ['productos.ver']);

      expect(await screen.findByRole('heading', { name: 'Sin permiso' })).toBeInTheDocument();
      expect(enrutador.state.location.pathname).toBe('/sin-permiso');
    });

    it('con solo productos.gestionar el menú lleva a la creación y esta abre sin errores', async function () {
      const usuario = userEvent.setup();
      const { enrutador } = await terminaEn('/', ['productos.gestionar']);
      const accesos = await screen.findAllByRole('link', { name: 'Productos' });
      for (const acceso of accesos) {
        expect(acceso).toHaveAttribute('href', '/productos/nuevo');
      }

      await usuario.click(accesos[0]);

      expect(await screen.findByRole('heading', { name: 'Nuevo producto' })).toBeInTheDocument();
      expect(enrutador.state.location.pathname).toBe('/productos/nuevo');
      expect(await screen.findByRole('option', { name: 'Aseo' })).toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(listarCategorias).not.toHaveBeenCalled();
    });

    it.each(['/productos', '/productos/1'])(
      'con solo productos.gestionar %s termina en /sin-permiso',
      async function (ruta) {
        const { enrutador } = await terminaEn(ruta, ['productos.gestionar']);

        expect(await screen.findByRole('heading', { name: 'Sin permiso' })).toBeInTheDocument();
        expect(enrutador.state.location.pathname).toBe('/sin-permiso');
      },
    );

    it.each(['/productos', '/productos/1', '/productos/nuevo'])(
      'con productos.ver y productos.gestionar abre %s',
      async function (ruta) {
        const { enrutador } = await terminaEn(ruta, ['productos.ver', 'productos.gestionar']);

        await waitFor(function () {
          expect(consultarEstado()).not.toBeInTheDocument();
        });
        expect(screen.queryByRole('heading', { name: 'Sin permiso' })).not.toBeInTheDocument();
        expect(enrutador.state.location.pathname).toBe(ruta);
        expect(screen.getAllByRole('link', { name: 'Productos' })[0]).toHaveAttribute(
          'href',
          '/productos',
        );
      },
    );
  });
});
