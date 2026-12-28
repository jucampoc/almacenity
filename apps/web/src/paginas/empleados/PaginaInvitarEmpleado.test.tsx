import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { ErrorApi } from '../../api/cliente';
import { invitarEmpleado, listarSolicitudesInvitacion } from '../../api/cuentas';
import { PaginaInvitarEmpleado } from './PaginaInvitarEmpleado';
import { buscarEstado } from '../../pruebas/consultas';

vi.mock('../../api/cuentas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/cuentas')>();
  return { ...original, invitarEmpleado: vi.fn(), listarSolicitudesInvitacion: vi.fn() };
});

const MENSAJE = 'Si el correo se puede usar, enviaremos la invitación.';
const invitar = vi.mocked(invitarEmpleado);

function ListaPrueba() {
  return <p>Lista</p>;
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
    vi.mocked(listarSolicitudesInvitacion).mockResolvedValue({
      solicitudes: [],
      total: 0,
      pagina: 1,
      tamano: 20,
    });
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

    expect(await buscarEstado()).toHaveTextContent(MENSAJE);
    expect(screen.getByLabelText('Nombre')).toHaveValue('');
    expect(vi.mocked(listarSolicitudesInvitacion)).toHaveBeenLastCalledWith('tienda', 1);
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
});
