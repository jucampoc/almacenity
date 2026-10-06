import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router';
import type { Rol } from '@almacenity/tipos';
import { crearSesion } from '../pruebas/sesion';
import { ContextoSesion, type ValorSesion } from '../sesion/contexto';
import type { EstadoInicioSesion } from './navegacion';
import { RutaProtegida } from './RutaProtegida';

function PaginaInicioSesionPrueba() {
  const ubicacion = useLocation();
  const estado = ubicacion.state as EstadoInicioSesion | null;
  return <p>Inicio de sesión desde {estado?.origen}</p>;
}

function renderizar(sesion: ValorSesion, roles?: Rol[]) {
  const enrutador = createMemoryRouter(
    [
      { path: '/iniciar-sesion', Component: PaginaInicioSesionPrueba },
      {
        path: '/sin-permiso',
        Component: function () {
          return <p>Página sin permiso</p>;
        },
      },
      {
        element: <RutaProtegida roles={roles} />,
        children: [
          {
            path: '/inventario',
            Component: function () {
              return <p>Contenido protegido</p>;
            },
          },
        ],
      },
    ],
    { initialEntries: ['/inventario?pagina=2'] },
  );
  return render(
    <ContextoSesion value={sesion}>
      <RouterProvider router={enrutador} />
    </ContextoSesion>,
  );
}

describe('RutaProtegida', function () {
  it('redirige a /iniciar-sesion sin sesión y guarda la ruta de origen', async function () {
    renderizar(crearSesion());

    expect(
      await screen.findByText('Inicio de sesión desde /inventario?pagina=2'),
    ).toBeInTheDocument();
  });

  it('muestra el contenido con sesión', async function () {
    renderizar(crearSesion({ usuario: { id: 2, nombre: 'Encargada', rol: 'encargada' } }));

    expect(await screen.findByText('Contenido protegido')).toBeInTheDocument();
  });

  it('muestra el indicador mientras carga', function () {
    renderizar(crearSesion({ cargando: true }));

    expect(screen.getByRole('status')).toHaveTextContent('Cargando…');
    expect(screen.queryByText('Contenido protegido')).not.toBeInTheDocument();
  });

  it('redirige a /sin-permiso con un rol no permitido', async function () {
    renderizar(crearSesion({ usuario: { id: 4, nombre: 'Distribuidor', rol: 'distribuidor' } }), [
      'encargada',
    ]);

    expect(await screen.findByText('Página sin permiso')).toBeInTheDocument();
  });

  it('deja pasar a un rol permitido', async function () {
    renderizar(crearSesion({ usuario: { id: 2, nombre: 'Encargada', rol: 'encargada' } }), [
      'encargada',
    ]);

    expect(await screen.findByText('Contenido protegido')).toBeInTheDocument();
  });

  it('deja pasar siempre al dueño', async function () {
    renderizar(crearSesion({ usuario: { id: 1, nombre: 'Dueño', rol: 'dueno' } }), ['encargada']);

    expect(await screen.findByText('Contenido protegido')).toBeInTheDocument();
  });
});
