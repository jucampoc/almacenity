import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router';
import { ErrorApi } from '../../api/cliente';
import { listarRoles } from '../../api/roles';
import {
  crearUsuarioConCredenciales,
  invitarUsuario,
  listarSolicitudesInvitacion,
} from '../../api/cuentas';
import { obtenerPerfilPropio } from '../../api/seguridad';
import { ROLES_PRUEBA } from '../../pruebas/roles';
import { crearPerfil, crearSesion } from '../../pruebas/sesion';
import { ContextoSesion, type ValorSesion } from '../../sesion/contexto';
import type { EstadoConAviso } from '../../utilidades/navegacion';
import { PaginaNuevoUsuario } from './PaginaNuevoUsuario';
import { buscarEstado } from '../../pruebas/consultas';

vi.mock('../../api/cuentas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/cuentas')>();
  return {
    ...original,
    crearUsuarioConCredenciales: vi.fn(),
    invitarUsuario: vi.fn(),
    listarSolicitudesInvitacion: vi.fn(),
  };
});

vi.mock('../../api/seguridad', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/seguridad')>();
  return { ...original, obtenerPerfilPropio: vi.fn() };
});

vi.mock('../../api/roles', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/roles')>();
  return { ...original, listarRoles: vi.fn() };
});

const MENSAJE = 'La cuenta del empleado quedó creada con sus credenciales.';
const crearSimulado = vi.mocked(crearUsuarioConCredenciales);
const listarRolesSimulado = vi.mocked(listarRoles);

function ListaPrueba() {
  const estado = useLocation().state as EstadoConAviso | null;
  return <p>Lista con aviso: {estado?.aviso ?? 'ninguno'}</p>;
}

const DUENO = { id: 1, nombre: 'Dueño', rolPredeterminado: 'dueno' as const };

function renderizar(sesion: ValorSesion = crearSesion({ usuario: DUENO })) {
  const clienteConsultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidar = vi.spyOn(clienteConsultas, 'invalidateQueries');
  const enrutador = createMemoryRouter(
    [
      { path: '/usuarios', Component: ListaPrueba },
      { path: '/usuarios/nuevo', Component: PaginaNuevoUsuario },
    ],
    { initialEntries: ['/usuarios/nuevo'] },
  );
  render(
    <QueryClientProvider client={clienteConsultas}>
      <ContextoSesion value={sesion}>
        <RouterProvider router={enrutador} />
      </ContextoSesion>
    </QueryClientProvider>,
  );
  return { enrutador, invalidar };
}

async function completarFormulario(rol: string) {
  const usuario = userEvent.setup();
  await screen.findByRole('option', { name: rol });
  await usuario.type(screen.getByLabelText('Nombre'), 'Nueva encargada');
  await usuario.type(screen.getByLabelText('Nombre de usuario'), 'nueva.encargada');
  await usuario.type(screen.getByLabelText('Contraseña inicial'), 'clave-inicial-123');
  await usuario.selectOptions(screen.getByLabelText('Rol'), rol);
  return usuario;
}

describe('PaginaNuevoUsuario', function () {
  beforeEach(function () {
    crearSimulado.mockReset();
    listarRolesSimulado.mockReset();
    listarRolesSimulado.mockResolvedValue(ROLES_PRUEBA);
    vi.mocked(obtenerPerfilPropio).mockResolvedValue({
      ...crearPerfil(DUENO),
      telefono: null,
      correo: null,
      correoVerificado: false,
      identificadorEmpresa: 'supertoys',
    });
    vi.mocked(listarSolicitudesInvitacion).mockResolvedValue({
      solicitudes: [],
      total: 0,
      pagina: 1,
      tamano: 20,
    });
  });

  it('muestra con qué usuario entrará el empleado', async function () {
    renderizar();

    await completarFormulario('Empacador');

    expect(await screen.findByText(/Entrará como nueva\.encargada@supertoys/)).toBeInTheDocument();
  });

  it('con un rol de administrador invita por correo, sin fijar usuario ni contraseña', async function () {
    vi.mocked(invitarUsuario).mockResolvedValue({ mensaje: 'Solicitud registrada.' });
    renderizar();
    const usuario = userEvent.setup();
    const grupo = await screen.findByRole('group', { name: 'Administrador de la empresa' });
    const opcion = within(grupo).getAllByRole<HTMLOptionElement>('option')[0]!;
    await usuario.selectOptions(screen.getByLabelText('Rol'), opcion);

    expect(screen.queryByLabelText('Nombre de usuario')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Contraseña inicial')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Correo')).toBeRequired();
    await usuario.type(screen.getByLabelText('Nombre'), 'Otra dueña');
    await usuario.type(screen.getByLabelText('Correo'), 'otra@correo.co');
    await usuario.click(screen.getByRole('button', { name: 'Enviar invitación' }));

    expect(await buscarEstado()).toHaveTextContent('Solicitud registrada.');
    expect(invitarUsuario).toHaveBeenCalledExactlyOnceWith({
      nombre: 'Otra dueña',
      correo: 'otra@correo.co',
      telefono: undefined,
      rolId: Number(opcion.value),
    });
    expect(crearSimulado).not.toHaveBeenCalled();
  });

  it('ofrece roles de empleado y excluye Cliente y Desarrollador', async function () {
    renderizar();

    expect(await screen.findByRole('option', { name: 'Bodega nocturna' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Empleados' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Cliente' })).not.toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Desarrollador' })).not.toBeInTheDocument();
  });

  it('requiere nombre de usuario y contraseña inicial, y deja el correo opcional', async function () {
    renderizar();
    await screen.findByRole('option', { name: 'Bodega nocturna' });

    expect(screen.getByLabelText('Nombre de usuario')).toBeRequired();
    expect(screen.getByLabelText('Contraseña inicial')).toBeRequired();
    expect(screen.getByLabelText('Correo (opcional)')).not.toBeRequired();
    expect(screen.getByLabelText('Teléfono (opcional)')).not.toBeRequired();
  });

  it('si no carga los roles muestra el error y permite reintentar', async function () {
    listarRolesSimulado.mockRejectedValueOnce(new ErrorApi(500, ['No pudimos cargar los roles']));
    renderizar();

    expect(await screen.findByText('No pudimos cargar los roles')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('option', { name: 'Bodega nocturna' })).toBeInTheDocument();
  });

  it('crea credenciales de empleado e invalida la lista de usuarios', async function () {
    crearSimulado.mockResolvedValue({ mensaje: MENSAJE });
    const { invalidar, enrutador } = renderizar();

    const usuario = await completarFormulario('Bodega nocturna');
    await usuario.click(screen.getByRole('button', { name: 'Crear empleado' }));

    expect(await buscarEstado()).toHaveTextContent(MENSAJE);
    expect(enrutador.state.location.pathname).toBe('/usuarios/nuevo');
    expect(screen.getByLabelText('Nombre')).toHaveValue('');
    expect(screen.getByLabelText('Correo (opcional)')).toHaveValue('');
    expect(screen.getByLabelText('Nombre de usuario')).toHaveValue('');
    expect(screen.getByLabelText('Contraseña inicial')).toHaveValue('');
    expect(invalidar).toHaveBeenCalledWith({
      queryKey: ['seguridad', 'solicitudes-invitacion'],
    });
    expect(crearSimulado).toHaveBeenCalledWith({
      nombre: 'Nueva encargada',
      nombreUsuario: 'nueva.encargada',
      contrasena: 'clave-inicial-123',
      correo: undefined,
      telefono: undefined,
      rolId: 6,
    });
    expect(invalidar).toHaveBeenCalledWith({ queryKey: ['usuarios'] });
    expect(invalidar).toHaveBeenCalledWith({ queryKey: ['roles', 'lista'] });
  });

  it('envía el teléfono de contacto si se escribe', async function () {
    crearSimulado.mockReturnValue(new Promise(function () {}));
    renderizar();

    const usuario = await completarFormulario('Empacador');
    await usuario.type(screen.getByLabelText('Teléfono (opcional)'), '3990003001');
    await usuario.click(screen.getByRole('button', { name: 'Crear empleado' }));

    expect(crearSimulado).toHaveBeenCalledWith(expect.objectContaining({ telefono: '3990003001' }));
  });

  it('un rol que ya no existe o es de otra empresa muestra el 400 y conserva el formulario', async function () {
    crearSimulado.mockRejectedValue(new ErrorApi(400, ['El rol no existe']));
    renderizar();

    const usuario = await completarFormulario('Bodega nocturna');
    await usuario.click(screen.getByRole('button', { name: 'Crear empleado' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('El rol no existe');
    expect(screen.getByLabelText('Nombre')).toHaveValue('Nueva encargada');
    expect(screen.getByLabelText('Rol')).toHaveValue('6');
  });

  it('deshabilita el botón mientras envía', async function () {
    crearSimulado.mockReturnValue(new Promise(function () {}));
    renderizar();

    const usuario = await completarFormulario('Empacador');
    await usuario.click(screen.getByRole('button', { name: 'Crear empleado' }));

    expect(await screen.findByRole('button', { name: 'Creando…' })).toBeDisabled();
  });

  it('Volver lleva a la lista', async function () {
    renderizar();

    await userEvent.click(screen.getByRole('link', { name: 'Volver' }));

    expect(await screen.findByText('Lista con aviso: ninguno')).toBeInTheDocument();
  });
});
