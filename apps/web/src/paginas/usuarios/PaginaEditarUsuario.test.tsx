import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { UsuarioResumen } from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import { listarRoles } from '../../api/roles';
import { actualizarUsuario, obtenerUsuario, restablecerContrasena } from '../../api/usuarios';
import { ROLES_PRUEBA } from '../../pruebas/roles';
import { crearSesion } from '../../pruebas/sesion';
import { ContextoSesion, type ValorSesion } from '../../sesion/contexto';
import { PaginaEditarUsuario } from './PaginaEditarUsuario';

vi.mock('../../api/usuarios', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/usuarios')>();
  return {
    ...original,
    obtenerUsuario: vi.fn(),
    actualizarUsuario: vi.fn(),
    restablecerContrasena: vi.fn(),
  };
});

vi.mock('../../api/roles', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/roles')>();
  return { ...original, listarRoles: vi.fn() };
});

const listarRolesSimulado = vi.mocked(listarRoles);
const obtenerUsuarioSimulado = vi.mocked(obtenerUsuario);
const actualizarUsuarioSimulado = vi.mocked(actualizarUsuario);
const restablecerContrasenaSimulado = vi.mocked(restablecerContrasena);

function crearUsuario(cambios: Partial<UsuarioResumen> = {}): UsuarioResumen {
  return {
    id: 5,
    nombre: 'Encargada de prueba',
    telefono: '3000000001',
    correo: 'encargada@correo.co',
    rol: 'encargada',
    clase: 'empleado',
    rolAsignado: { id: 2, nombre: 'Encargada', clase: 'empleado' },
    activo: true,
    creadoEn: '2026-10-01T12:00:00.000Z',
    ...cambios,
  };
}

function renderizar(id: number, sesion: ValorSesion = crearSesion({ usuario: DUENO })) {
  const clienteConsultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const enrutador = createMemoryRouter(
    [
      { path: '/usuarios/:id', Component: PaginaEditarUsuario },
      {
        path: '/usuarios',
        Component: function () {
          return <p>Lista de usuarios</p>;
        },
      },
    ],
    { initialEntries: [`/usuarios/${id}`] },
  );
  render(
    <QueryClientProvider client={clienteConsultas}>
      <ContextoSesion value={sesion}>
        <RouterProvider router={enrutador} />
      </ContextoSesion>
    </QueryClientProvider>,
  );
}

const DUENO = { id: 1, nombre: 'Dueño', rol: 'dueno' as const };

function botonGuardar() {
  return screen.getByRole('button', { name: 'Guardar cambios' });
}

describe('PaginaEditarUsuario', function () {
  beforeEach(function () {
    obtenerUsuarioSimulado.mockReset();
    actualizarUsuarioSimulado.mockReset();
    restablecerContrasenaSimulado.mockReset();
    listarRolesSimulado.mockReset();
    listarRolesSimulado.mockResolvedValue(ROLES_PRUEBA);
    obtenerUsuarioSimulado.mockResolvedValue(crearUsuario());
    actualizarUsuarioSimulado.mockImplementation(function (_id, cambios) {
      const { rolId, ...resto } = cambios;
      const rol = ROLES_PRUEBA.find(function (opcion) {
        return opcion.id === rolId;
      });
      return Promise.resolve(
        crearUsuario({
          ...resto,
          ...(rol ? { rolAsignado: { id: rol.id, nombre: rol.nombre, clase: rol.clase } } : {}),
          correo: cambios.correo === undefined ? 'encargada@correo.co' : cambios.correo,
        }),
      );
    });
  });

  it('carga y muestra los datos del usuario', async function () {
    renderizar(5);

    expect(await screen.findByLabelText('Nombre')).toHaveValue('Encargada de prueba');
    expect(obtenerUsuarioSimulado).toHaveBeenCalledWith(5);
    expect(screen.getByText('3000000001')).toBeInTheDocument();
    expect(screen.getByLabelText('Correo (opcional)')).toHaveValue('encargada@correo.co');
    expect(await screen.findByRole('option', { name: 'Bodega nocturna' })).toBeInTheDocument();
    expect(screen.getByLabelText('Rol')).toHaveValue('2');
    expect(screen.getByLabelText('Usuario activo')).toBeChecked();
    expect(botonGuardar()).toBeDisabled();
  });

  it('muestra el rol fijo para un cliente', async function () {
    obtenerUsuarioSimulado.mockResolvedValue(
      crearUsuario({
        rol: 'cliente',
        clase: 'cliente',
        rolAsignado: { id: 5, nombre: 'Cliente', clase: 'cliente' },
      }),
    );
    renderizar(5);

    await screen.findByLabelText('Nombre');

    expect(screen.queryByLabelText('Rol')).not.toBeInTheDocument();
    expect(screen.getByText('Cliente')).toBeInTheDocument();
    expect(
      screen.getByText(/Un cliente no puede cambiar a un rol de empleado/),
    ).toBeInTheDocument();
  });

  it('al dueño le ofrece los roles de dueño y de empleado, sin Cliente', async function () {
    renderizar(5);

    await screen.findByRole('option', { name: 'Bodega nocturna' });
    const opciones = within(screen.getByLabelText('Rol'))
      .getAllByRole('option')
      .map(function (opcion) {
        return opcion.textContent;
      });

    expect(opciones).toEqual([
      'Selecciona un rol',
      'Dueño',
      'Encargada',
      'Empacador',
      'Distribuidor',
      'Bodega nocturna',
    ]);
  });

  it('el rol de un desarrollador es de solo lectura', async function () {
    obtenerUsuarioSimulado.mockResolvedValue(
      crearUsuario({
        id: 7,
        nombre: 'Desarrollador',
        rol: 'desarrollador',
        clase: 'desarrollador',
        rolAsignado: null,
      }),
    );
    renderizar(7);

    await screen.findByLabelText('Nombre');
    expect(screen.queryByLabelText('Rol')).not.toBeInTheDocument();
    expect(
      screen.getByText('El rol desarrollador se asigna y se retira desde la plataforma.'),
    ).toBeInTheDocument();
  });

  it('quien no es dueño ve el rol sin poder cambiarlo', async function () {
    renderizar(
      5,
      crearSesion({ usuario: { id: 2, nombre: 'Desarrollador', rol: 'desarrollador' } }),
    );

    await screen.findByLabelText('Nombre');
    expect(screen.queryByLabelText('Rol')).not.toBeInTheDocument();
    expect(screen.getByText('Encargada')).toBeInTheDocument();
    expect(
      screen.getByText('Solo el dueño de la empresa puede cambiar el rol.'),
    ).toBeInTheDocument();
  });

  it('el propio dueño no puede cambiar su rol ni desactivarse', async function () {
    obtenerUsuarioSimulado.mockResolvedValue(
      crearUsuario({
        id: 1,
        nombre: 'Dueño',
        rol: 'dueno',
        clase: 'dueno',
        rolAsignado: { id: 1, nombre: 'Dueño', clase: 'dueno' },
      }),
    );
    renderizar(1);

    expect(await screen.findByLabelText('Rol')).toBeDisabled();
    expect(screen.getByLabelText('Usuario activo')).toBeDisabled();
    expect(
      screen.getByText('No puedes cambiar tu propio rol ni desactivarte.'),
    ).toBeInTheDocument();
  });

  it('desactivar pide confirmación y Cancelar no guarda', async function () {
    const usuario = userEvent.setup();
    renderizar(5);
    const casilla = await screen.findByLabelText('Usuario activo');

    await usuario.click(casilla);

    const confirmacion = screen.getByRole('alertdialog');
    expect(botonGuardar()).toBeDisabled();
    await usuario.click(within(confirmacion).getByRole('button', { name: 'Cancelar' }));

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(casilla).toBeChecked();
    expect(actualizarUsuarioSimulado).not.toHaveBeenCalled();

    await usuario.click(casilla);
    await usuario.click(screen.getByRole('button', { name: 'Confirmar desactivación' }));

    expect(actualizarUsuarioSimulado).toHaveBeenCalledWith(5, { activo: false });
    expect(await screen.findByText('Cambios guardados')).toBeInTheDocument();
  });

  it('envía solo los campos que cambiaron', async function () {
    const usuario = userEvent.setup();
    renderizar(5);
    const nombre = await screen.findByLabelText('Nombre');

    await usuario.clear(nombre);
    await usuario.type(nombre, 'Encargada principal');
    await screen.findByRole('option', { name: 'Bodega nocturna' });
    await usuario.selectOptions(screen.getByLabelText('Rol'), 'Bodega nocturna');
    await usuario.click(botonGuardar());

    expect(actualizarUsuarioSimulado).toHaveBeenCalledWith(5, {
      nombre: 'Encargada principal',
      rolId: 6,
    });
    expect(await screen.findByText('Cambios guardados')).toBeInTheDocument();
    expect(botonGuardar()).toBeDisabled();
    expect(screen.getByLabelText('Rol')).toHaveValue('6');
  });

  it('un rol que ya no existe responde 400 y conserva lo editado', async function () {
    actualizarUsuarioSimulado.mockRejectedValue(new ErrorApi(400, ['El rol no existe']));
    const usuario = userEvent.setup();
    renderizar(5);
    const nombre = await screen.findByLabelText('Nombre');
    await screen.findByRole('option', { name: 'Bodega nocturna' });

    await usuario.clear(nombre);
    await usuario.type(nombre, 'Encargada nocturna');
    await usuario.selectOptions(screen.getByLabelText('Rol'), 'Bodega nocturna');
    await usuario.click(botonGuardar());

    expect(await screen.findByRole('alert')).toHaveTextContent('El rol no existe');
    expect(nombre).toHaveValue('Encargada nocturna');
    expect(screen.getByLabelText('Rol')).toHaveValue('6');
    expect(listarRolesSimulado.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('vaciar el correo envía null', async function () {
    const usuario = userEvent.setup();
    renderizar(5);

    await usuario.clear(await screen.findByLabelText('Correo (opcional)'));
    await usuario.click(botonGuardar());

    expect(actualizarUsuarioSimulado).toHaveBeenCalledWith(5, { correo: null });
  });

  it('al editar su propio nombre, el dueño refresca la sesión', async function () {
    const refrescarSesion = vi.fn().mockResolvedValue(undefined);
    obtenerUsuarioSimulado.mockResolvedValue(
      crearUsuario({
        id: 1,
        nombre: 'Dueño',
        rol: 'dueno',
        clase: 'dueno',
        rolAsignado: { id: 1, nombre: 'Dueño', clase: 'dueno' },
      }),
    );
    const usuario = userEvent.setup();
    renderizar(1, crearSesion({ usuario: DUENO, refrescarSesion }));
    const nombre = await screen.findByLabelText('Nombre');

    await usuario.clear(nombre);
    await usuario.type(nombre, 'Dueño principal');
    await usuario.click(botonGuardar());

    await screen.findByText('Cambios guardados');
    expect(actualizarUsuarioSimulado).toHaveBeenCalledWith(1, { nombre: 'Dueño principal' });
    expect(refrescarSesion).toHaveBeenCalledTimes(1);
  });

  it('restablece la contraseña y limpia el campo', async function () {
    restablecerContrasenaSimulado.mockResolvedValue(undefined);
    const usuario = userEvent.setup();
    renderizar(5);
    const campo = await screen.findByLabelText('Nueva contraseña');

    await usuario.type(campo, 'nueva-clave-1');
    await usuario.click(screen.getByRole('button', { name: 'Restablecer contraseña' }));

    expect(await screen.findByText('Contraseña restablecida')).toBeInTheDocument();
    expect(restablecerContrasenaSimulado).toHaveBeenCalledWith(5, { contrasena: 'nueva-clave-1' });
    expect(campo).toHaveValue('');
  });

  it('muestra "El usuario no existe" con un 404', async function () {
    obtenerUsuarioSimulado.mockRejectedValue(new ErrorApi(404, ['El usuario no existe']));
    renderizar(999);

    expect(await screen.findByText('El usuario no existe.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('link', { name: 'Volver a la lista de usuarios' }));
    expect(await screen.findByText('Lista de usuarios')).toBeInTheDocument();
  });
});
