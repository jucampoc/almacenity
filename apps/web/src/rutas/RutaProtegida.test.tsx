import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router';
import type { ClaseUsuario, Permiso, Rol } from '@almacenity/tipos';
import { crearSesion } from '../pruebas/sesion';
import { ContextoSesion, type ValorSesion } from '../sesion/contexto';
import type { EstadoInicioSesion } from './navegacion';
import { RutaProtegida } from './RutaProtegida';

function PaginaInicioSesionPrueba() {
  const ubicacion = useLocation();
  const estado = ubicacion.state as EstadoInicioSesion | null;
  return <p>Inicio de sesión desde {estado?.origen}</p>;
}

function renderizar(
  sesion: ValorSesion,
  permisos?: Permiso[],
  soloRol?: Rol,
  soloClase?: ClaseUsuario,
) {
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
        element: <RutaProtegida permisos={permisos} soloRol={soloRol} soloClase={soloClase} />,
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
  it('una ruta solo para la clase dueño deja entrar al dueño y manda a /sin-permiso a los demás', async function () {
    const { unmount } = renderizar(
      crearSesion({ usuario: { id: 1, nombre: 'Dueño', rol: 'dueno' } }),
      ['roles.administrar'],
      undefined,
      'dueno',
    );
    expect(await screen.findByText('Contenido protegido')).toBeInTheDocument();
    unmount();

    renderizar(
      crearSesion({ usuario: { id: 5, nombre: 'Desarrollador', rol: 'desarrollador' } }),
      ['roles.administrar'],
      undefined,
      'dueno',
    );
    expect(await screen.findByText('Página sin permiso')).toBeInTheDocument();
  });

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

  it('redirige a /sin-permiso sin ninguno de los permisos de la ruta', async function () {
    renderizar(crearSesion({ usuario: { id: 4, nombre: 'Distribuidor', rol: 'distribuidor' } }), [
      'categorias.gestionar',
    ]);

    expect(await screen.findByText('Página sin permiso')).toBeInTheDocument();
  });

  it('deja pasar con uno de los permisos de la ruta', async function () {
    renderizar(crearSesion({ usuario: { id: 4, nombre: 'Distribuidor', rol: 'distribuidor' } }), [
      'pedidos.ver_todos',
      'pedidos.ver_propios',
    ]);

    expect(await screen.findByText('Contenido protegido')).toBeInTheDocument();
  });

  it('el dueño ya no pasa por su rol: sin el permiso va a /sin-permiso', async function () {
    renderizar(crearSesion({ usuario: { id: 1, nombre: 'Dueño', rol: 'dueno' } }), [
      'categorias.gestionar',
    ]);

    expect(await screen.findByText('Página sin permiso')).toBeInTheDocument();
  });

  it('deja pasar un permiso concedido aunque el rol no lo traiga', async function () {
    renderizar(
      crearSesion({
        usuario: {
          id: 1,
          nombre: 'Dueño',
          rol: 'dueno',
          permisos: ['usuarios.gestionar', 'categorias.gestionar'],
        },
      }),
      ['categorias.gestionar'],
    );

    expect(await screen.findByText('Contenido protegido')).toBeInTheDocument();
  });

  it('una ruta de un solo rol rechaza a otro rol aunque tenga el permiso', async function () {
    renderizar(
      crearSesion({
        usuario: {
          id: 9,
          nombre: 'Desarrollador',
          rol: 'desarrollador',
          permisos: ['mis_pedidos.ver'],
        },
      }),
      ['mis_pedidos.ver'],
      'cliente',
    );

    expect(await screen.findByText('Página sin permiso')).toBeInTheDocument();
  });

  it('una ruta de un solo rol deja pasar a ese rol con el permiso', async function () {
    renderizar(
      crearSesion({ usuario: { id: 5, nombre: 'Cliente', rol: 'cliente' } }),
      ['mis_pedidos.ver'],
      'cliente',
    );

    expect(await screen.findByText('Contenido protegido')).toBeInTheDocument();
  });
});
