import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router';
import { ErrorApi } from '../../api/cliente';
import { anularInvitacion, invitarEmpleado } from '../../api/cuentas';
import type { EstadoConAviso } from '../../utilidades/navegacion';
import { PaginaInvitarEmpleado } from './PaginaInvitarEmpleado';

vi.mock('../../api/cuentas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/cuentas')>();
  return { ...original, invitarEmpleado: vi.fn(), anularInvitacion: vi.fn() };
});

const MENSAJE = 'Si el correo se puede usar, enviaremos la invitación.';
const invitar = vi.mocked(invitarEmpleado);
const anular = vi.mocked(anularInvitacion);

function ListaPrueba() {
  const estado = useLocation().state as EstadoConAviso | null;
  return <p>Lista con aviso: {estado?.aviso ?? 'ninguno'}</p>;
}

function renderizar() {
  const clienteConsultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const enrutador = createMemoryRouter(
    [
      { path: '/empleados', Component: ListaPrueba },
      { path: '/empleados/nuevo', Component: PaginaInvitarEmpleado },
    ],
    { initialEntries: ['/empleados/nuevo'] },
  );
  render(
    <QueryClientProvider client={clienteConsultas}>
      <RouterProvider router={enrutador} />
    </QueryClientProvider>,
  );
}

describe('PaginaInvitarEmpleado', function () {
  beforeEach(function () {
    invitar.mockReset();
    anular.mockReset();
  });

  it('invita con el rol Empleado fijo, sin elegir rol ni contraseña', async function () {
    invitar.mockResolvedValue({ mensaje: MENSAJE });
    const usuario = userEvent.setup();
    renderizar();

    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(document.querySelector('input[type="password"]')).toBeNull();
    await usuario.type(screen.getByLabelText('Nombre'), 'Persona nueva');
    await usuario.type(screen.getByLabelText('Correo'), 'persona@correo.co');
    await usuario.click(screen.getByRole('button', { name: 'Enviar invitación' }));

    expect(await screen.findByText(`Lista con aviso: ${MENSAJE}`)).toBeInTheDocument();
    expect(invitar).toHaveBeenCalledWith({
      nombre: 'Persona nueva',
      correo: 'persona@correo.co',
      telefono: undefined,
    });
  });

  it('un error de la api se muestra y conserva el formulario', async function () {
    invitar.mockRejectedValue(new ErrorApi(409, ['El teléfono ya está registrado']));
    const usuario = userEvent.setup();
    renderizar();

    await usuario.type(screen.getByLabelText('Nombre'), 'Persona nueva');
    await usuario.type(screen.getByLabelText('Correo'), 'persona@correo.co');
    await usuario.click(screen.getByRole('button', { name: 'Enviar invitación' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('El teléfono ya está registrado');
    expect(screen.getByLabelText('Nombre')).toHaveValue('Persona nueva');
  });

  it('anula por correo y muestra solo el mensaje de la api, exista o no la invitación (D248)', async function () {
    const mensaje =
      'Recibimos la solicitud. Si había una invitación pendiente, su enlace deja de servir.';
    anular.mockResolvedValue({ mensaje });
    const usuario = userEvent.setup();
    renderizar();

    await usuario.type(screen.getByLabelText('Correo de la invitación'), ' otra@correo.co ');
    await usuario.click(screen.getByRole('button', { name: 'Anular invitación' }));

    expect(await screen.findByText(mensaje)).toBeInTheDocument();
    expect(anular).toHaveBeenCalledWith('empleados', 'otra@correo.co');
    expect(invitar).not.toHaveBeenCalled();
  });
});
