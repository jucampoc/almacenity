import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router';
import { ErrorApi } from '../../api/cliente';
import { invitarEmpleado } from '../../api/cuentas';
import type { EstadoConAviso } from '../../utilidades/navegacion';
import { PaginaInvitarEmpleado } from './PaginaInvitarEmpleado';

vi.mock('../../api/cuentas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/cuentas')>();
  return { ...original, invitarEmpleado: vi.fn() };
});

const invitar = vi.mocked(invitarEmpleado);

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
  });

  it('invita con el rol Empleado fijo, sin elegir rol ni contraseña', async function () {
    invitar.mockResolvedValue({
      usuario: {
        id: 30,
        nombre: 'Persona nueva',
        telefono: null,
        correo: 'persona@correo.co',
        correoVerificado: false,
        clase: 'empleado',
        rolAsignado: { id: 9, nombre: 'Empleado', clase: 'empleado' },
        activo: false,
        pendienteActivacion: true,
        creadoEn: '2026-12-07T12:00:00.000Z',
      },
      venceEn: '2026-12-10T12:00:00.000Z',
    });
    const usuario = userEvent.setup();
    renderizar();

    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(document.querySelector('input[type="password"]')).toBeNull();
    await usuario.type(screen.getByLabelText('Nombre'), 'Persona nueva');
    await usuario.type(screen.getByLabelText('Correo'), 'persona@correo.co');
    await usuario.click(screen.getByRole('button', { name: 'Enviar invitación' }));

    expect(
      await screen.findByText('Lista con aviso: Invitación enviada a persona@correo.co'),
    ).toBeInTheDocument();
    expect(invitar).toHaveBeenCalledWith({
      nombre: 'Persona nueva',
      correo: 'persona@correo.co',
      telefono: undefined,
    });
  });

  it('un correo en uso muestra el error de la api', async function () {
    invitar.mockRejectedValue(new ErrorApi(409, ['El correo ya está registrado']));
    const usuario = userEvent.setup();
    renderizar();

    await usuario.type(screen.getByLabelText('Nombre'), 'Persona nueva');
    await usuario.type(screen.getByLabelText('Correo'), 'persona@correo.co');
    await usuario.click(screen.getByRole('button', { name: 'Enviar invitación' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('El correo ya está registrado');
    expect(screen.getByLabelText('Nombre')).toHaveValue('Persona nueva');
  });
});
