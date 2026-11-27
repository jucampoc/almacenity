import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router';
import { ErrorApi } from '../../api/cliente';
import { crearUsuario } from '../../api/usuarios';
import { crearSesion } from '../../pruebas/sesion';
import { ContextoSesion, type ValorSesion } from '../../sesion/contexto';
import type { EstadoConAviso } from '../../utilidades/navegacion';
import { PaginaNuevoUsuario } from './PaginaNuevoUsuario';

vi.mock('../../api/usuarios', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/usuarios')>();
  return { ...original, crearUsuario: vi.fn() };
});

const crearUsuarioSimulado = vi.mocked(crearUsuario);

function ListaPrueba() {
  const estado = useLocation().state as EstadoConAviso | null;
  return <p>Lista con aviso: {estado?.aviso ?? 'ninguno'}</p>;
}

const DUENO = { id: 1, nombre: 'Dueño', rol: 'dueno' as const };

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
  await usuario.type(screen.getByLabelText('Nombre'), 'Nueva encargada');
  await usuario.type(screen.getByLabelText('Teléfono'), '3990003001');
  await usuario.type(screen.getByLabelText('Contraseña'), 'clave-segura');
  await usuario.selectOptions(screen.getByLabelText('Rol'), rol);
  return usuario;
}

describe('PaginaNuevoUsuario', function () {
  beforeEach(function () {
    crearUsuarioSimulado.mockReset();
  });

  it('solo el desarrollador puede elegir el rol Desarrollador', function () {
    renderizar();
    expect(screen.queryByRole('option', { name: 'Desarrollador' })).not.toBeInTheDocument();
  });

  it('el desarrollador ve la opción Desarrollador', function () {
    renderizar(crearSesion({ usuario: { id: 2, nombre: 'Desarrollador', rol: 'desarrollador' } }));
    expect(screen.getByRole('option', { name: 'Desarrollador' })).toBeInTheDocument();
  });

  it('muestra la dirección solo cuando el rol es cliente', async function () {
    renderizar();

    expect(screen.queryByLabelText('Dirección')).not.toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('Rol'), 'cliente');
    expect(screen.getByLabelText('Dirección')).toBeRequired();
    await userEvent.selectOptions(screen.getByLabelText('Rol'), 'empacador');
    expect(screen.queryByLabelText('Dirección')).not.toBeInTheDocument();
  });

  it('crea el usuario, invalida la lista y vuelve con el aviso', async function () {
    crearUsuarioSimulado.mockResolvedValue({
      id: 20,
      nombre: 'Nueva encargada',
      telefono: '3990003001',
      correo: null,
      rol: 'encargada',
      clase: 'empleado',
      rolAsignado: { id: 2, nombre: 'Encargada', clase: 'empleado' },
      activo: true,
      creadoEn: '2026-10-06T12:00:00.000Z',
    });
    const { invalidar } = renderizar();

    const usuario = await completarFormulario('encargada');
    await usuario.click(screen.getByRole('button', { name: 'Crear usuario' }));

    expect(await screen.findByText('Lista con aviso: Usuario creado')).toBeInTheDocument();
    expect(crearUsuarioSimulado).toHaveBeenCalledWith({
      nombre: 'Nueva encargada',
      telefono: '3990003001',
      contrasena: 'clave-segura',
      rol: 'encargada',
      correo: undefined,
      direccion: undefined,
    });
    expect(invalidar).toHaveBeenCalledWith({ queryKey: ['usuarios'] });
  });

  it('envía la dirección y el correo de un cliente', async function () {
    crearUsuarioSimulado.mockReturnValue(new Promise(function () {}));
    renderizar();

    const usuario = await completarFormulario('cliente');
    await usuario.type(screen.getByLabelText('Correo (opcional)'), 'cliente@correo.co');
    await usuario.type(screen.getByLabelText('Dirección'), 'Calle 8 # 1-2');
    await usuario.click(screen.getByRole('button', { name: 'Crear usuario' }));

    expect(crearUsuarioSimulado).toHaveBeenCalledWith(
      expect.objectContaining({
        rol: 'cliente',
        correo: 'cliente@correo.co',
        direccion: 'Calle 8 # 1-2',
      }),
    );
  });

  it('muestra el 409 de teléfono repetido', async function () {
    crearUsuarioSimulado.mockRejectedValue(new ErrorApi(409, ['El teléfono ya está registrado']));
    renderizar();

    const usuario = await completarFormulario('empacador');
    await usuario.click(screen.getByRole('button', { name: 'Crear usuario' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('El teléfono ya está registrado');
    expect(screen.getByRole('button', { name: 'Crear usuario' })).toBeEnabled();
  });

  it('deshabilita el botón mientras envía', async function () {
    crearUsuarioSimulado.mockReturnValue(new Promise(function () {}));
    renderizar();

    const usuario = await completarFormulario('empacador');
    await usuario.click(screen.getByRole('button', { name: 'Crear usuario' }));

    expect(await screen.findByRole('button', { name: 'Guardando…' })).toBeDisabled();
  });

  it('Cancelar vuelve a la lista', async function () {
    renderizar();

    await userEvent.click(screen.getByRole('link', { name: 'Cancelar' }));

    expect(await screen.findByText('Lista con aviso: ninguno')).toBeInTheDocument();
  });
});
