import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { UsuarioResumen } from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import { listarRoles } from '../../api/roles';
import { iniciarRestablecimiento, reenviarInvitacion, revocarInvitacion } from '../../api/cuentas';
import { actualizarUsuario, obtenerUsuario } from '../../api/usuarios';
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
  };
});

vi.mock('../../api/cuentas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/cuentas')>();
  return {
    ...original,
    iniciarRestablecimiento: vi.fn(),
    reenviarInvitacion: vi.fn(),
    revocarInvitacion: vi.fn(),
  };
});

vi.mock('../../api/roles', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/roles')>();
  return { ...original, listarRoles: vi.fn() };
});

const listarRolesSimulado = vi.mocked(listarRoles);
const obtenerUsuarioSimulado = vi.mocked(obtenerUsuario);
const actualizarUsuarioSimulado = vi.mocked(actualizarUsuario);
const restablecimientoSimulado = vi.mocked(iniciarRestablecimiento);
const reenvioSimulado = vi.mocked(reenviarInvitacion);
const revocacionSimulada = vi.mocked(revocarInvitacion);

function crearUsuario(cambios: Partial<UsuarioResumen> = {}): UsuarioResumen {
  return {
    id: 5,
    nombre: 'Encargada de prueba',
    telefono: '3000000001',
    correo: 'encargada@correo.co',
    correoVerificado: true,
    pendienteActivacion: false,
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

const DUENO = { id: 1, nombre: 'Dueño', rolPredeterminado: 'dueno' as const };

function botonGuardar() {
  return screen.getByRole('button', { name: 'Guardar cambios' });
}

describe('PaginaEditarUsuario', function () {
  beforeEach(function () {
    obtenerUsuarioSimulado.mockReset();
    actualizarUsuarioSimulado.mockReset();
    restablecimientoSimulado.mockReset();
    reenvioSimulado.mockReset();
    revocacionSimulada.mockReset();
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
        }),
      );
    });
  });

  it('carga y muestra los datos del usuario', async function () {
    renderizar(5);

    expect(await screen.findByLabelText('Nombre')).toHaveValue('Encargada de prueba');
    expect(obtenerUsuarioSimulado).toHaveBeenCalledWith(5);
    expect(screen.getByText('3000000001')).toBeInTheDocument();
    expect(screen.getByText('encargada@correo.co')).toBeInTheDocument();
    expect(screen.queryByLabelText(/Correo/)).not.toBeInTheDocument();
    expect(document.querySelector('input[type="password"]')).toBeNull();
    expect(await screen.findByRole('option', { name: 'Bodega nocturna' })).toBeInTheDocument();
    expect(screen.getByLabelText('Rol')).toHaveValue('2');
    expect(screen.getByLabelText('Usuario activo')).toBeChecked();
    expect(botonGuardar()).toBeDisabled();
  });

  it('muestra el rol fijo para un cliente', async function () {
    obtenerUsuarioSimulado.mockResolvedValue(
      crearUsuario({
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
      'Administrador de la empresa',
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
      crearSesion({
        usuario: { id: 2, nombre: 'Desarrollador', rolPredeterminado: 'desarrollador' },
      }),
    );

    await screen.findByLabelText('Nombre');
    expect(screen.queryByLabelText('Rol')).not.toBeInTheDocument();
    expect(screen.getByText('Encargada')).toBeInTheDocument();
    expect(
      screen.getByText('Solo el Administrador de la empresa puede cambiar el rol.'),
    ).toBeInTheDocument();
  });

  it('el propio dueño no puede cambiar su rol ni desactivarse', async function () {
    obtenerUsuarioSimulado.mockResolvedValue(
      crearUsuario({
        id: 1,
        nombre: 'Dueño',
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

  it('al editar su propio nombre, el dueño refresca la sesión', async function () {
    const refrescarSesion = vi.fn().mockResolvedValue(undefined);
    obtenerUsuarioSimulado.mockResolvedValue(
      crearUsuario({
        id: 1,
        nombre: 'Dueño',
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

  it('inicia el restablecimiento sin pedir ni mostrar una contraseña', async function () {
    restablecimientoSimulado.mockResolvedValue({ mensaje: 'Enviamos el enlace.' });
    const usuario = userEvent.setup();
    renderizar(5);

    await usuario.click(
      await screen.findByRole('button', { name: 'Enviar enlace de restablecimiento' }),
    );

    expect(await screen.findByText('Enviamos el enlace.')).toBeInTheDocument();
    expect(restablecimientoSimulado).toHaveBeenCalledWith('usuarios', 5);
  });

  it('avisa que sin correo verificado no llegará el enlace', async function () {
    obtenerUsuarioSimulado.mockResolvedValue(crearUsuario({ correoVerificado: false }));
    renderizar(5);

    expect(
      await screen.findByText('Esta cuenta no tiene un correo verificado: no recibirá el enlace.'),
    ).toBeInTheDocument();
  });

  it('una invitación pendiente se reenvía con el correo corregido o se anula', async function () {
    const pendiente = crearUsuario({
      activo: false,
      pendienteActivacion: true,
      correoVerificado: false,
    });
    obtenerUsuarioSimulado.mockResolvedValue(pendiente);
    const mensaje = 'Si el correo se puede usar, enviaremos la invitación.';
    reenvioSimulado.mockResolvedValue({ mensaje });
    revocacionSimulada.mockResolvedValue(pendiente);
    const usuario = userEvent.setup();
    renderizar(5);

    const correo = await screen.findByLabelText('Correo de la invitación');
    expect(screen.getByLabelText('Usuario activo')).toBeDisabled();
    expect(
      screen.queryByRole('button', { name: 'Enviar enlace de restablecimiento' }),
    ).not.toBeInTheDocument();
    await usuario.clear(correo);
    await usuario.type(correo, 'corregido@correo.co');
    await usuario.click(screen.getByRole('button', { name: 'Reenviar invitación' }));

    expect(reenvioSimulado).toHaveBeenCalledWith('usuarios', 5, 'corregido@correo.co');
    expect(await screen.findByText(mensaje)).toBeInTheDocument();
    expect(obtenerUsuarioSimulado).toHaveBeenCalledTimes(1);

    await usuario.clear(correo);
    await usuario.type(correo, pendiente.correo as string);
    await usuario.click(screen.getByRole('button', { name: 'Reenviar invitación' }));
    expect(reenvioSimulado).toHaveBeenLastCalledWith('usuarios', 5, pendiente.correo);

    await usuario.click(screen.getByRole('button', { name: 'Anular invitación' }));
    expect(revocacionSimulada).toHaveBeenCalledWith('usuarios', 5);
  });

  it('muestra "El usuario no existe" con un 404', async function () {
    obtenerUsuarioSimulado.mockRejectedValue(new ErrorApi(404, ['El usuario no existe']));
    renderizar(999);

    expect(await screen.findByText('El usuario no existe.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('link', { name: 'Volver a la lista de usuarios' }));
    expect(await screen.findByText('Lista de usuarios')).toBeInTheDocument();
  });
});
