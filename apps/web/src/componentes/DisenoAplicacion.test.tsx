import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { renderizarComo } from '../pruebas/catalogo';
import { crearSesion, type UsuarioDePrueba } from '../pruebas/sesion';
import { ContextoSesion, type ValorSesion } from '../sesion/contexto';
import { DisenoAplicacion } from './DisenoAplicacion';
import { RUTA_LOGO_MARCA } from './navegacion/MarcaAplicacion';

const DISTRIBUIDOR: UsuarioDePrueba = {
  id: 4,
  nombre: 'Distribuidor',
  rolPredeterminado: 'distribuidor',
};
const ENCARGADA: UsuarioDePrueba = { id: 2, nombre: 'Marta', rolPredeterminado: 'encargada' };

function renderizar(sesion: ValorSesion, ruta = '/pedidos') {
  vi.stubGlobal(
    'fetch',
    vi.fn(async function () {
      return new Response(JSON.stringify({ total: 0 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }),
  );
  const enrutador = createMemoryRouter(
    [
      {
        path: '/iniciar-sesion',
        Component: function () {
          return <p>Pantalla de inicio de sesión</p>;
        },
      },
      {
        Component: DisenoAplicacion,
        children: [
          {
            path: '*',
            Component: function () {
              return <p>Contenido</p>;
            },
          },
        ],
      },
    ],
    { initialEntries: [ruta] },
  );
  const clienteConsultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={clienteConsultas}>
      <ContextoSesion value={sesion}>
        <RouterProvider router={enrutador} />
      </ContextoSesion>
    </QueryClientProvider>,
  );
}

function nombresDeEnlaces(contenedor: HTMLElement): string[] {
  return within(contenedor)
    .getAllByRole('link')
    .map(function (enlace) {
      return enlace.textContent ?? '';
    });
}

afterEach(function () {
  vi.unstubAllGlobals();
});

describe('DisenoAplicacion', function () {
  it('el nombre y la foto de la cuenta llevan a «Mi cuenta» en el menú lateral y en el encabezado', function () {
    renderizar(crearSesion({ usuario: DISTRIBUIDOR }), '/mi-cuenta');

    for (const contenedor of [screen.getByRole('complementary'), screen.getByRole('banner')]) {
      const enlace = within(contenedor).getByRole('link', {
        name: 'Mi cuenta: Distribuidor, Distribuidor',
      });
      expect(enlace).toHaveAttribute('href', '/mi-cuenta');
      expect(enlace).toHaveAttribute('aria-current', 'page');
    }
  });

  it('sin secciones no muestra una barra inferior vacía', function () {
    renderizar(
      crearSesion({ usuario: { id: 9, nombre: 'Dev', rolPredeterminado: 'desarrollador' } }),
    );

    expect(screen.getAllByRole('navigation', { name: 'Secciones' })).toHaveLength(1);
  });

  it('muestra solo las secciones del rol en el menú lateral y en la barra, y resalta la activa', function () {
    renderizar(crearSesion({ usuario: DISTRIBUIDOR }));

    const [menuLateral, barra] = screen.getAllByRole('navigation', { name: 'Secciones' });
    expect(nombresDeEnlaces(menuLateral)).toEqual(['Pedidos', 'Catálogo', 'Entregas', 'Cobros']);
    expect(nombresDeEnlaces(barra)).toEqual(['Pedidos', 'Catálogo', 'Entregas', 'Cobros']);
    expect(within(barra).getByRole('link', { name: 'Pedidos' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(barra).queryByRole('button', { name: 'Más' })).not.toBeInTheDocument();
    expect(screen.getAllByText('Distribuidor').length).toBeGreaterThan(0);
    expect(screen.getByText('Contenido')).toBeInTheDocument();
  });

  it('con la empresa suspendida muestra el aviso de solo lectura y sin suspensión no (15k)', function () {
    const dueno: UsuarioDePrueba = { id: 1, nombre: 'Dueña', rolPredeterminado: 'dueno' };
    const { unmount } = renderizar(crearSesion({ usuario: dueno }));
    expect(
      screen.queryByRole('heading', { name: 'Empresa suspendida: modo de solo lectura' }),
    ).not.toBeInTheDocument();
    unmount();

    renderizar(crearSesion({ usuario: { ...dueno, empresaSuspendida: true } }));
    const aviso = screen.getByRole('status', { name: 'Empresa suspendida: modo de solo lectura' });
    expect(aviso).toHaveTextContent('Puedes consultar la información, pero no hacer cambios.');
    expect(screen.getByText('Contenido')).toBeInTheDocument();
  });

  it('el encabezado muestra el nombre del rol asignado, también de un rol personalizado', function () {
    renderizar(
      crearSesion({
        usuario: {
          ...ENCARGADA,
          rolAsignado: { id: 6, nombre: 'Bodega nocturna', clase: 'empleado' },
        },
      }),
    );

    expect(screen.getAllByText('Bodega nocturna').length).toBeGreaterThan(0);
    expect(screen.queryByText('Encargada')).not.toBeInTheDocument();
  });

  it('sin rol de empresa, el desarrollador aparece con el nombre de su clase', function () {
    renderizar(
      crearSesion({ usuario: { id: 9, nombre: 'Dev', rolPredeterminado: 'desarrollador' } }),
    );

    expect(screen.getAllByText('Desarrollador').length).toBeGreaterThan(0);
  });

  it('un rol de empleado personalizado con muchas secciones prioriza en la barra las de uso diario', function () {
    renderizar(
      crearSesion({
        usuario: {
          ...ENCARGADA,
          rolAsignado: { id: 6, nombre: 'Bodega nocturna', clase: 'empleado' },
        },
      }),
      '/facturas',
    );

    const barra = screen.getAllByRole('navigation', { name: 'Secciones' })[1];
    expect(nombresDeEnlaces(barra)).toEqual(['Productos', 'Entradas', 'Alertas', 'Pedidos']);
  });

  it('con más de cinco secciones la barra muestra las de uso diario y el resto en Más', async function () {
    const usuario = userEvent.setup();
    renderizar(crearSesion({ usuario: ENCARGADA }), '/facturas');

    const barra = screen.getAllByRole('navigation', { name: 'Secciones' })[1];
    expect(nombresDeEnlaces(barra)).toEqual(['Productos', 'Entradas', 'Alertas', 'Pedidos']);
    const botonMas = within(barra).getByRole('button', { name: 'Más' });
    expect(botonMas).toHaveAttribute('aria-expanded', 'false');

    await usuario.click(botonMas);

    expect(botonMas).toHaveAttribute('aria-expanded', 'true');
    const panel = screen.getByRole('navigation', { name: 'Más secciones' });
    expect(nombresDeEnlaces(panel)).toEqual([
      'Categorías',
      'Ubicaciones',
      'Devoluciones',
      'Catálogo',
      'Entregas',
      'Facturas',
      'Cobros',
    ]);

    await usuario.click(within(panel).getByRole('link', { name: 'Ubicaciones' }));

    expect(screen.queryByRole('navigation', { name: 'Más secciones' })).not.toBeInTheDocument();
    expect(botonMas).toHaveAttribute('aria-expanded', 'false');
  });

  it('el panel de Más se cierra al tocar fuera', async function () {
    const usuario = userEvent.setup();
    renderizar(crearSesion({ usuario: ENCARGADA }));

    await usuario.click(screen.getByRole('button', { name: 'Más' }));
    await usuario.click(screen.getByRole('button', { name: 'Cerrar más secciones' }));

    expect(screen.queryByRole('navigation', { name: 'Más secciones' })).not.toBeInTheDocument();
  });

  it('cerrar sesión llama a cerrarSesion y lleva a /iniciar-sesion', async function () {
    const cerrarSesion = vi.fn();
    renderizar(crearSesion({ usuario: DISTRIBUIDOR, cerrarSesion }));

    await userEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }));

    expect(cerrarSesion).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('Pantalla de inicio de sesión')).toBeInTheDocument();
  });

  it('en el celular se sale con el botón Salir del encabezado', async function () {
    const cerrarSesion = vi.fn();
    renderizar(crearSesion({ usuario: DISTRIBUIDOR, cerrarSesion }));

    await userEvent.click(screen.getByRole('button', { name: 'Salir' }));

    expect(cerrarSesion).toHaveBeenCalledTimes(1);
  });

  describe('marca de la aplicación', function () {
    function marcas() {
      return {
        escritorio: within(screen.getByRole('complementary')).getByRole('link', {
          name: 'Almacenity, ir al inicio',
        }),
        movil: within(screen.getByRole('banner')).getByRole('link', {
          name: 'Almacenity, ir al inicio',
        }),
      };
    }

    it.each(['escritorio', 'movil'] as const)(
      'en %s es un enlace a /inicio con el logo existente y el nombre visible',
      function (vista) {
        renderizar(crearSesion({ usuario: ENCARGADA }));

        const marca = marcas()[vista];
        expect(marca).toHaveAttribute('href', '/inicio');
        expect(marca).toHaveTextContent('Almacenity');
        const logo = within(marca).getByRole('presentation');
        expect(logo).toHaveAttribute('src', RUTA_LOGO_MARCA);
        expect(logo).toHaveAttribute('alt', '');
        expect(logo).toHaveAttribute('width', '32');
        expect(logo).toHaveAttribute('height', '32');
        expect(marca).toHaveClass('min-h-control');
      },
    );

    it('la marca no forma parte de la lista de secciones', function () {
      renderizar(crearSesion({ usuario: DISTRIBUIDOR }));

      const [menuLateral, barra] = screen.getAllByRole('navigation', { name: 'Secciones' });
      expect(
        within(menuLateral).queryByRole('link', { name: 'Almacenity, ir al inicio' }),
      ).not.toBeInTheDocument();
      expect(
        within(barra).queryByRole('link', { name: 'Almacenity, ir al inicio' }),
      ).not.toBeInTheDocument();
    });

    it('el encabezado móvil conserva el botón Salir junto a la marca', function () {
      renderizar(crearSesion({ usuario: DISTRIBUIDOR }));

      const encabezado = screen.getByRole('banner');
      expect(within(encabezado).getByRole('button', { name: 'Salir' })).toBeInTheDocument();
      expect(marcas().movil.parentElement).toHaveClass('flex-1', 'min-w-0');
    });

    it.each(['escritorio', 'movil'] as const)(
      'al activarla en %s navega sin recargar a la página inicial de la sesión',
      async function (vista) {
        const usuario = userEvent.setup();
        const enrutador = renderizarComo(ENCARGADA, '/categorias');
        await screen.findByRole('heading', { level: 1, name: 'Categorías' });

        await usuario.click(marcas()[vista]);

        expect(enrutador.state.location.pathname).toBe('/inicio');
        expect(
          await screen.findByRole('heading', { level: 1, name: 'Hola, Marta' }),
        ).toBeInTheDocument();
      },
    );
  });

  it('oculta al imprimir el menú lateral, el encabezado y la barra inferior', function () {
    renderizar(crearSesion({ usuario: ENCARGADA }));

    const navegaciones = screen.getAllByRole('navigation', { name: 'Secciones' });
    expect(navegaciones[0].closest('aside')?.className).toContain('print:hidden!');
    expect(navegaciones[1].className).toContain('print:hidden!');
    expect(screen.getByRole('banner').className).toContain('print:hidden!');
    expect(screen.getByRole('main').className).toContain('print:p-0');
  });
});
