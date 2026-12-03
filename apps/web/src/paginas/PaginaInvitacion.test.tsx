import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { ErrorApi } from '../api/cliente';
import { aceptarInvitacion } from '../api/seguridad';
import { PaginaInvitacion } from './PaginaInvitacion';

vi.mock('../api/seguridad', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../api/seguridad')>();
  return { ...original, aceptarInvitacion: vi.fn() };
});

const aceptarSimulado = vi.mocked(aceptarInvitacion);
const TOKEN = 'A'.repeat(43);

function PaginaInicioSesionDePrueba() {
  return <p>Inicio de sesión</p>;
}

function renderizar(hash: string) {
  const enrutador = createMemoryRouter(
    [
      { path: '/invitacion', Component: PaginaInvitacion },
      { path: '/iniciar-sesion', Component: PaginaInicioSesionDePrueba },
    ],
    { initialEntries: [{ pathname: '/invitacion', hash }] },
  );
  render(<RouterProvider router={enrutador} />);
  return enrutador;
}

async function completar(confirmacion = 'clave-segura') {
  const usuario = userEvent.setup();
  await usuario.type(screen.getByLabelText('Nombre'), ' Ana Pérez ');
  await usuario.type(screen.getByLabelText('Teléfono'), '3101234567');
  await usuario.type(screen.getByLabelText('Contraseña'), 'clave-segura');
  await usuario.type(screen.getByLabelText('Confirma la contraseña'), confirmacion);
  return usuario;
}

describe('PaginaInvitacion', function () {
  beforeEach(function () {
    aceptarSimulado.mockReset();
  });

  it('sin token en el enlace no muestra el formulario', function () {
    renderizar('');
    expect(screen.getByRole('heading', { name: 'Enlace incompleto' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Contraseña')).not.toBeInTheDocument();
  });

  it('envía el token del fragmento y lleva al inicio de sesión con el teléfono', async function () {
    aceptarSimulado.mockResolvedValue(undefined);
    const enrutador = renderizar(`#${TOKEN}`);
    expect(document.title).toBe('Activar cuenta de Administrador de la empresa · Almacenity');
    const usuario = await completar();
    await usuario.click(screen.getByRole('button', { name: 'Activar cuenta' }));
    expect(aceptarSimulado).toHaveBeenCalledWith({
      token: TOKEN,
      nombre: 'Ana Pérez',
      telefono: '3101234567',
      contrasena: 'clave-segura',
    });
    expect(await screen.findByText('Inicio de sesión')).toBeInTheDocument();
    expect(enrutador.state.location.state).toEqual({ origen: '/', telefono: '3101234567' });
  });

  it('no envía si las contraseñas no coinciden', async function () {
    renderizar(`#${TOKEN}`);
    const usuario = await completar('otra-clave');
    await usuario.click(screen.getByRole('button', { name: 'Activar cuenta' }));
    expect(screen.getByText('Las contraseñas no coinciden')).toBeInTheDocument();
    expect(aceptarSimulado).not.toHaveBeenCalled();
  });

  it('muestra el error genérico de la API', async function () {
    aceptarSimulado.mockRejectedValue(
      new ErrorApi(400, ['La invitación no es válida o ya no está vigente.']),
    );
    renderizar(`#${TOKEN}`);
    const usuario = await completar();
    await usuario.click(screen.getByRole('button', { name: 'Activar cuenta' }));
    expect(
      await screen.findByText('La invitación no es válida o ya no está vigente.'),
    ).toBeInTheDocument();
  });
});
