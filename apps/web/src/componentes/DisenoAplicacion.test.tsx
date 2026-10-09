import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { UsuarioSesion } from '@almacenity/tipos';
import { crearSesion } from '../pruebas/sesion';
import { ContextoSesion, type ValorSesion } from '../sesion/contexto';
import { DisenoAplicacion } from './DisenoAplicacion';

const DISTRIBUIDOR: UsuarioSesion = { id: 4, nombre: 'Distribuidor', rol: 'distribuidor' };

function renderizar(sesion: ValorSesion) {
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
    { initialEntries: ['/pedidos'] },
  );
  return render(
    <ContextoSesion value={sesion}>
      <RouterProvider router={enrutador} />
    </ContextoSesion>,
  );
}

function nombresDeEnlaces(contenedor: HTMLElement): string[] {
  return within(contenedor)
    .getAllByRole('link')
    .map(function (enlace) {
      return enlace.textContent ?? '';
    });
}

describe('DisenoAplicacion', function () {
  it('muestra solo las secciones del rol y resalta la activa', function () {
    renderizar(crearSesion({ usuario: DISTRIBUIDOR }));

    const navegacion = screen.getByRole('navigation', { name: 'Secciones' });
    expect(nombresDeEnlaces(navegacion)).toEqual(['Pedidos', 'Catálogo', 'Entregas', 'Cobros']);
    expect(within(navegacion).getByRole('link', { name: 'Pedidos' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByText('Distribuidor', { selector: 'p.text-slate-500' })).toBeInTheDocument();
    expect(screen.getByText('Contenido')).toBeInTheDocument();
  });

  it('el botón de menú alterna aria-expanded y el panel se cierra al elegir una sección', async function () {
    const usuario = userEvent.setup();
    renderizar(crearSesion({ usuario: DISTRIBUIDOR }));
    const botonMenu = screen.getByRole('button', { name: 'Menú' });

    expect(botonMenu).toHaveAttribute('aria-expanded', 'false');
    expect(botonMenu).toHaveAttribute('aria-controls', 'menu-movil');
    expect(screen.getAllByRole('navigation', { name: 'Secciones' })).toHaveLength(1);

    await usuario.click(botonMenu);

    expect(botonMenu).toHaveAttribute('aria-expanded', 'true');
    const navegaciones = screen.getAllByRole('navigation', { name: 'Secciones' });
    expect(navegaciones).toHaveLength(2);

    await usuario.click(within(navegaciones[0]).getByRole('link', { name: 'Cobros' }));

    expect(botonMenu).toHaveAttribute('aria-expanded', 'false');
  });

  it('el panel se cierra al tocar fuera', async function () {
    const usuario = userEvent.setup();
    renderizar(crearSesion({ usuario: DISTRIBUIDOR }));
    const botonMenu = screen.getByRole('button', { name: 'Menú' });

    await usuario.click(botonMenu);
    await usuario.click(screen.getByRole('button', { name: 'Cerrar menú' }));

    expect(botonMenu).toHaveAttribute('aria-expanded', 'false');
  });

  it('cerrar sesión llama a cerrarSesion y lleva a /iniciar-sesion', async function () {
    const cerrarSesion = vi.fn();
    renderizar(crearSesion({ usuario: DISTRIBUIDOR, cerrarSesion }));

    await userEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }));

    expect(cerrarSesion).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('Pantalla de inicio de sesión')).toBeInTheDocument();
  });
});
