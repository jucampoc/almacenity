import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { UsuarioSesion } from '@almacenity/tipos';
import { crearSesion } from '../pruebas/sesion';
import { ContextoSesion, type ValorSesion } from '../sesion/contexto';
import { DisenoAplicacion } from './DisenoAplicacion';

const DISTRIBUIDOR: UsuarioSesion = { id: 4, nombre: 'Distribuidor', rol: 'distribuidor' };
const ENCARGADA: UsuarioSesion = { id: 2, nombre: 'Marta', rol: 'encargada' };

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
      'Facturas',
      'Devoluciones',
      'Catálogo',
      'Entregas',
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

  it('oculta al imprimir el menú lateral, el encabezado y la barra inferior', function () {
    renderizar(crearSesion({ usuario: ENCARGADA }));

    const navegaciones = screen.getAllByRole('navigation', { name: 'Secciones' });
    expect(navegaciones[0].closest('aside')?.className).toContain('print:hidden!');
    expect(navegaciones[1].className).toContain('print:hidden!');
    expect(screen.getByRole('banner').className).toContain('print:hidden!');
    expect(screen.getByRole('main').className).toContain('print:p-0');
  });
});
