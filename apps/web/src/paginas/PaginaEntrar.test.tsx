import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { CODIGO_MAXIMO_SESIONES } from '@almacenity/tipos';
import { ErrorApi } from '../api/cliente';
import { crearSesion } from '../pruebas/sesion';
import { ContextoSesion, type ValorSesion } from '../sesion/contexto';
import { AYUDA_MAXIMO_SESIONES, PaginaEntrar } from './PaginaEntrar';

function renderizar(sesion: ValorSesion) {
  const enrutador = createMemoryRouter(
    [
      { path: '/entrar', Component: PaginaEntrar },
      {
        path: '/pedidos',
        Component: function () {
          return <p>Pedidos</p>;
        },
      },
      {
        path: '/',
        Component: function () {
          return <p>Inicio</p>;
        },
      },
      {
        path: '/verificacion-en-dos-pasos',
        Component: function () {
          return <p>Verificación</p>;
        },
      },
    ],
    { initialEntries: [{ pathname: '/entrar', state: { origen: '/pedidos' } }] },
  );
  render(
    <ContextoSesion value={sesion}>
      <RouterProvider router={enrutador} />
    </ContextoSesion>,
  );
}

async function completarYEnviar() {
  const usuario = userEvent.setup();
  await usuario.type(screen.getByLabelText('Código de empresa'), 'bodega');
  await usuario.type(screen.getByLabelText('Correo'), 'ana@prueba.co');
  await usuario.type(screen.getByLabelText('Contraseña'), 'clave');
  await usuario.click(screen.getByRole('button', { name: 'Ingresar' }));
}

describe('PaginaEntrar', function () {
  it('pide código de empresa, correo y contraseña, sin teléfono, y vuelve al origen', async function () {
    const iniciarSesionCentral = vi.fn().mockResolvedValue(undefined);
    renderizar(crearSesion({ iniciarSesionCentral }));

    expect(screen.queryByLabelText('Teléfono')).not.toBeInTheDocument();
    await completarYEnviar();

    expect(iniciarSesionCentral).toHaveBeenCalledWith('bodega', 'ana@prueba.co', 'clave');
    expect(await screen.findByText('Pedidos')).toBeInTheDocument();
  });

  it('si la cuenta requiere MFA lleva a la verificación en dos pasos', async function () {
    const iniciarSesionCentral = vi.fn().mockResolvedValue('mfa');
    renderizar(crearSesion({ iniciarSesionCentral }));

    await completarYEnviar();

    expect(await screen.findByText('Verificación')).toBeInTheDocument();
  });

  it('muestra el mensaje genérico de la API y borra la contraseña', async function () {
    const iniciarSesionCentral = vi
      .fn()
      .mockRejectedValue(new ErrorApi(401, ['No se pudo iniciar sesión con esos datos.']));
    renderizar(crearSesion({ iniciarSesionCentral }));

    await completarYEnviar();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se pudo iniciar sesión con esos datos.',
    );
    expect(screen.getByLabelText('Contraseña')).toHaveValue('');
    expect(screen.queryByText(AYUDA_MAXIMO_SESIONES)).not.toBeInTheDocument();
  });

  it('al rechazar la sexta sesión explica cómo cerrar una existente', async function () {
    const iniciarSesionCentral = vi.fn().mockRejectedValue(
      new ErrorApi(409, ['Ya tienes cinco sesiones abiertas en esta empresa.'], {
        codigo: CODIGO_MAXIMO_SESIONES,
      }),
    );
    renderizar(crearSesion({ iniciarSesionCentral }));

    await completarYEnviar();

    expect(await screen.findByText(AYUDA_MAXIMO_SESIONES)).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Ya tienes cinco sesiones abiertas');
  });
});
