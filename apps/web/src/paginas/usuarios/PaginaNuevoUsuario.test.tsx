import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router';
import { ErrorApi } from '../../api/cliente';
import { listarRoles } from '../../api/roles';
import { crearUsuario } from '../../api/usuarios';
import { ROLES_PRUEBA } from '../../pruebas/roles';
import { crearSesion } from '../../pruebas/sesion';
import { ContextoSesion, type ValorSesion } from '../../sesion/contexto';
import type { EstadoConAviso } from '../../utilidades/navegacion';
import { PaginaNuevoUsuario } from './PaginaNuevoUsuario';

vi.mock('../../api/usuarios', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/usuarios')>();
  return { ...original, crearUsuario: vi.fn() };
});

vi.mock('../../api/roles', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/roles')>();
  return { ...original, listarRoles: vi.fn() };
});

const crearUsuarioSimulado = vi.mocked(crearUsuario);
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
  await usuario.type(screen.getByLabelText('Teléfono'), '3990003001');
  await usuario.type(screen.getByLabelText('Contraseña'), 'clave-segura');
  await usuario.selectOptions(screen.getByLabelText('Rol'), rol);
  return usuario;
}

describe('PaginaNuevoUsuario', function () {
  beforeEach(function () {
    crearUsuarioSimulado.mockReset();
    listarRolesSimulado.mockReset();
    listarRolesSimulado.mockResolvedValue(ROLES_PRUEBA);
  });

  it('ofrece los roles reales de la empresa agrupados por clase, sin Desarrollador', async function () {
    renderizar();

    expect(await screen.findByRole('option', { name: 'Bodega nocturna' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Administrador de la empresa' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Empleados' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Cliente' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Desarrollador' })).not.toBeInTheDocument();
  });

  it('muestra la dirección solo cuando el rol es de clase cliente', async function () {
    renderizar();
    await screen.findByRole('option', { name: 'Cliente' });

    expect(screen.queryByLabelText('Dirección')).not.toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('Rol'), 'Cliente');
    expect(screen.getByLabelText('Dirección')).toBeRequired();
    await userEvent.selectOptions(screen.getByLabelText('Rol'), 'Empacador');
    expect(screen.queryByLabelText('Dirección')).not.toBeInTheDocument();
  });

  it('si no carga los roles muestra el error y permite reintentar', async function () {
    listarRolesSimulado.mockRejectedValueOnce(new ErrorApi(500, ['No pudimos cargar los roles']));
    renderizar();

    expect(await screen.findByText('No pudimos cargar los roles')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('option', { name: 'Bodega nocturna' })).toBeInTheDocument();
  });

  it('crea el usuario, invalida la lista y vuelve con el aviso', async function () {
    crearUsuarioSimulado.mockResolvedValue({
      id: 20,
      nombre: 'Nueva encargada',
      telefono: '3990003001',
      correo: null,
      clase: 'empleado',
      rolAsignado: { id: 2, nombre: 'Encargada', clase: 'empleado' },
      activo: true,
      creadoEn: '2026-10-06T12:00:00.000Z',
    });
    const { invalidar } = renderizar();

    const usuario = await completarFormulario('Bodega nocturna');
    await usuario.click(screen.getByRole('button', { name: 'Crear usuario' }));

    expect(await screen.findByText('Lista con aviso: Usuario creado')).toBeInTheDocument();
    expect(crearUsuarioSimulado).toHaveBeenCalledWith({
      nombre: 'Nueva encargada',
      telefono: '3990003001',
      contrasena: 'clave-segura',
      rolId: 6,
      correo: undefined,
      direccion: undefined,
    });
    expect(invalidar).toHaveBeenCalledWith({ queryKey: ['usuarios'] });
    expect(invalidar).toHaveBeenCalledWith({ queryKey: ['roles', 'lista'] });
  });

  it('envía la dirección y el correo de un cliente', async function () {
    crearUsuarioSimulado.mockReturnValue(new Promise(function () {}));
    renderizar();

    const usuario = await completarFormulario('Cliente');
    await usuario.type(screen.getByLabelText('Correo (opcional)'), 'cliente@correo.co');
    await usuario.type(screen.getByLabelText('Dirección'), 'Calle 8 # 1-2');
    await usuario.click(screen.getByRole('button', { name: 'Crear usuario' }));

    expect(crearUsuarioSimulado).toHaveBeenCalledWith(
      expect.objectContaining({
        rolId: 5,
        correo: 'cliente@correo.co',
        direccion: 'Calle 8 # 1-2',
      }),
    );
  });

  it('muestra el 409 de teléfono repetido', async function () {
    crearUsuarioSimulado.mockRejectedValue(new ErrorApi(409, ['El teléfono ya está registrado']));
    renderizar();

    const usuario = await completarFormulario('Empacador');
    await usuario.click(screen.getByRole('button', { name: 'Crear usuario' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('El teléfono ya está registrado');
    expect(screen.getByRole('button', { name: 'Crear usuario' })).toBeEnabled();
    expect(screen.getByLabelText('Nombre')).toHaveValue('Nueva encargada');
  });

  it('un rol que ya no existe o es de otra empresa muestra el 400 y conserva el formulario', async function () {
    crearUsuarioSimulado.mockRejectedValue(new ErrorApi(400, ['El rol no existe']));
    renderizar();

    const usuario = await completarFormulario('Bodega nocturna');
    await usuario.click(screen.getByRole('button', { name: 'Crear usuario' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('El rol no existe');
    expect(screen.getByLabelText('Nombre')).toHaveValue('Nueva encargada');
    expect(screen.getByLabelText('Rol')).toHaveValue('6');
  });

  it('deshabilita el botón mientras envía', async function () {
    crearUsuarioSimulado.mockReturnValue(new Promise(function () {}));
    renderizar();

    const usuario = await completarFormulario('Empacador');
    await usuario.click(screen.getByRole('button', { name: 'Crear usuario' }));

    expect(await screen.findByRole('button', { name: 'Guardando…' })).toBeDisabled();
  });

  it('Cancelar vuelve a la lista', async function () {
    renderizar();

    await userEvent.click(screen.getByRole('link', { name: 'Cancelar' }));

    expect(await screen.findByText('Lista con aviso: ninguno')).toBeInTheDocument();
  });
});
