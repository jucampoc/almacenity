import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { UsuarioResumen } from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import { listarUsuarios } from '../../api/usuarios';
import { crearSesion } from '../../pruebas/sesion';
import { ContextoSesion, type ValorSesion } from '../../sesion/contexto';
import { PaginaUsuarios } from './PaginaUsuarios';

const SESION_DUENO = crearSesion({ usuario: { id: 1, nombre: 'Dueño', rol: 'dueno' } });

vi.mock('../../api/usuarios', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/usuarios')>();
  return { ...original, listarUsuarios: vi.fn() };
});

const listarUsuariosSimulado = vi.mocked(listarUsuarios);

const USUARIOS: UsuarioResumen[] = [
  {
    id: 2,
    nombre: 'Encargada de prueba',
    telefono: '3000000001',
    correo: 'encargada@almacenity.co',
    rol: 'encargada',
    clase: 'empleado',
    rolAsignado: { id: 2, nombre: 'Encargada', clase: 'empleado' },
    activo: true,
    creadoEn: '2026-10-01T15:00:00.000Z',
  },
  {
    id: 3,
    nombre: 'Empacador de prueba',
    telefono: '3000000002',
    correo: null,
    rol: 'empacador',
    clase: 'empleado',
    rolAsignado: { id: 3, nombre: 'Empacador', clase: 'empleado' },
    activo: false,
    creadoEn: '2026-10-02T15:00:00.000Z',
  },
];

function renderizar(
  ruta: string | { pathname: string; state: unknown } = '/usuarios',
  sesion: ValorSesion = SESION_DUENO,
) {
  const clienteConsultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const enrutador = createMemoryRouter(
    [
      { path: '/usuarios', Component: PaginaUsuarios },
      {
        path: '/usuarios/nuevo',
        Component: function () {
          return <p>Formulario nuevo</p>;
        },
      },
      {
        path: '/usuarios/roles',
        Component: function () {
          return <p>Lista de roles</p>;
        },
      },
    ],
    { initialEntries: [ruta] },
  );
  render(
    <QueryClientProvider client={clienteConsultas}>
      <ContextoSesion value={sesion}>
        <RouterProvider router={enrutador} />
      </ContextoSesion>
    </QueryClientProvider>,
  );
  return enrutador;
}

describe('PaginaUsuarios', function () {
  beforeEach(function () {
    listarUsuariosSimulado.mockReset();
    listarUsuariosSimulado.mockResolvedValue(USUARIOS);
  });

  afterEach(function () {
    vi.useRealTimers();
  });

  it('muestra los usuarios devueltos en la tabla y en las tarjetas', async function () {
    renderizar();

    const tabla = await screen.findByRole('table');
    const filas = within(tabla).getAllByRole('row');
    expect(filas).toHaveLength(3);
    expect(within(filas[1]).getByRole('link', { name: 'Encargada de prueba' })).toHaveAttribute(
      'href',
      '/usuarios/2',
    );
    expect(within(filas[1]).getByText('encargada@almacenity.co')).toBeInTheDocument();
    expect(within(filas[1]).getByText('Activo')).toBeInTheDocument();
    expect(within(filas[2]).getByText('Inactivo')).toBeInTheDocument();
    expect(within(filas[2]).getByText('—')).toBeInTheDocument();
    expect(screen.getAllByText('Empacador de prueba')).toHaveLength(2);
    expect(listarUsuariosSimulado).toHaveBeenCalledWith({});
  });

  it('consulta con la búsqueda solo después de la espera', async function () {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const enrutador = renderizar();
    await screen.findByRole('table');

    await usuario.type(screen.getByLabelText('Buscar'), 'Ana');

    expect(listarUsuariosSimulado).not.toHaveBeenCalledWith({ busqueda: 'A' });
    expect(listarUsuariosSimulado).not.toHaveBeenCalledWith({ busqueda: 'Ana' });

    await act(async function () {
      await vi.advanceTimersByTimeAsync(300);
    });

    await waitFor(function () {
      expect(listarUsuariosSimulado).toHaveBeenLastCalledWith({ busqueda: 'Ana' });
    });
    expect(listarUsuariosSimulado).not.toHaveBeenCalledWith({ busqueda: 'An' });
    expect(enrutador.state.location.search).toBe('?busqueda=Ana');
  });

  it('cambiar el rol actualiza la URL y la consulta', async function () {
    const enrutador = renderizar();
    await screen.findByRole('table');

    await userEvent.selectOptions(screen.getByLabelText('Rol'), 'cliente');

    await waitFor(function () {
      expect(listarUsuariosSimulado).toHaveBeenLastCalledWith({ rol: 'cliente' });
    });
    expect(enrutador.state.location.search).toBe('?rol=cliente');
  });

  it('lee el filtro inicial desde la URL', async function () {
    renderizar('/usuarios?busqueda=300&rol=empacador');

    await screen.findByRole('table');

    expect(listarUsuariosSimulado).toHaveBeenCalledWith({ busqueda: '300', rol: 'empacador' });
    expect(screen.getByLabelText('Buscar')).toHaveValue('300');
    expect(screen.getByLabelText('Rol')).toHaveValue('empacador');
  });

  it('muestra el error de la api y Reintentar vuelve a consultar', async function () {
    listarUsuariosSimulado.mockRejectedValueOnce(new ErrorApi(500, ['Fallo del servidor']));
    renderizar();

    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent('Fallo del servidor');

    await userEvent.click(within(alerta).getByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByRole('table')).toBeInTheDocument();
    expect(listarUsuariosSimulado).toHaveBeenCalledTimes(2);
  });

  it('muestra el estado vacío cuando no hay coincidencias', async function () {
    listarUsuariosSimulado.mockResolvedValue([]);
    renderizar();

    expect(await screen.findByText('No hay usuarios que coincidan')).toBeInTheDocument();
  });

  it('el botón Nuevo usuario lleva a /usuarios/nuevo', async function () {
    renderizar();

    await userEvent.click(screen.getByRole('link', { name: 'Nuevo usuario' }));

    expect(await screen.findByText('Formulario nuevo')).toBeInTheDocument();
  });

  it('el dueño llega a los roles desde la lista', async function () {
    renderizar();

    await userEvent.click(screen.getByRole('link', { name: 'Administrar roles' }));

    expect(await screen.findByText('Lista de roles')).toBeInTheDocument();
  });

  it('quien no es dueño no ve crear usuario ni administrar roles', async function () {
    renderizar(
      '/usuarios',
      crearSesion({ usuario: { id: 9, nombre: 'Desarrollador', rol: 'desarrollador' } }),
    );

    await screen.findByRole('table');
    expect(screen.queryByRole('link', { name: 'Nuevo usuario' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Administrar roles' })).not.toBeInTheDocument();
  });

  it('muestra el nombre del rol asignado, también de un rol creado por el dueño', async function () {
    listarUsuariosSimulado.mockResolvedValue([
      { ...USUARIOS[0], rolAsignado: { id: 6, nombre: 'Bodega nocturna', clase: 'empleado' } },
    ]);
    renderizar();

    const tabla = await screen.findByRole('table');
    expect(within(tabla).getByText('Bodega nocturna')).toBeInTheDocument();
  });

  it('muestra el aviso recibido una sola vez y lo quita del historial', async function () {
    const enrutador = renderizar({ pathname: '/usuarios', state: { aviso: 'Usuario creado' } });

    expect(await screen.findByText('Usuario creado')).toBeInTheDocument();
    await waitFor(function () {
      expect(enrutador.state.location.state).toBeNull();
    });
    expect(enrutador.state.location.pathname).toBe('/usuarios');
  });

  it('no muestra aviso si se llega sin estado, como al recargar', async function () {
    renderizar();

    await screen.findByRole('table');

    expect(screen.queryByText('Usuario creado')).not.toBeInTheDocument();
  });
});
