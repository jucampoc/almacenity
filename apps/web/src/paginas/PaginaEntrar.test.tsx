import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import {
  CODIGO_ACEPTACIONES_PENDIENTES,
  CODIGO_MAXIMO_SESIONES,
  type TextoLegal,
} from '@almacenity/tipos';
import { ErrorApi } from '../api/cliente';
import { consultarDisponibilidadGoogle } from '../api/google';
import { crearSesion } from '../pruebas/sesion';
import { ContextoSesion, type ValorSesion } from '../sesion/contexto';
import { AYUDA_MAXIMO_SESIONES, PaginaEntrar } from './PaginaEntrar';

vi.mock('../api/google');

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
    <QueryClientProvider client={new QueryClient()}>
      <ContextoSesion value={sesion}>
        <RouterProvider router={enrutador} />
      </ContextoSesion>
    </QueryClientProvider>,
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
  beforeEach(function () {
    vi.mocked(consultarDisponibilidadGoogle).mockResolvedValue({ disponible: false });
  });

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

  describe('con aceptaciones pendientes', function () {
    const TERMINOS: TextoLegal = {
      finalidad: 'terminos',
      version: 'prueba-1',
      url: 'https://ejemplo.test/terminos',
    };
    const AVISO: TextoLegal = {
      finalidad: 'aviso_tratamiento',
      version: 'prueba-a',
      url: 'https://ejemplo.test/aviso',
    };

    function pendientes(mensaje: string, textos: TextoLegal[]) {
      return new ErrorApi(409, [mensaje], { codigo: CODIGO_ACEPTACIONES_PENDIENTES, textos });
    }

    it('sin ninguna aceptación pide las dos, con su enlace, y entra al enviarlas', async function () {
      const iniciarSesionCentral = vi
        .fn()
        .mockRejectedValueOnce(pendientes('Faltan aceptaciones.', [TERMINOS, AVISO]))
        .mockResolvedValueOnce('completo');
      const usuario = userEvent.setup();
      renderizar(crearSesion({ iniciarSesionCentral }));
      await completarYEnviar();

      const continuar = await screen.findByRole('button', { name: 'Aceptar y continuar' });
      expect(continuar).toBeDisabled();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Leer los términos y condiciones' })).toHaveAttribute(
        'href',
        TERMINOS.url,
      );
      await usuario.click(screen.getByLabelText('Acepto los términos y condiciones'));
      expect(continuar).toBeDisabled();
      await usuario.click(
        screen.getByLabelText('Acepto el aviso de tratamiento de datos personales'),
      );
      await usuario.click(continuar);

      expect(iniciarSesionCentral).toHaveBeenLastCalledWith('bodega', 'ana@prueba.co', 'clave', {
        terminos: 'prueba-1',
        avisoTratamiento: 'prueba-a',
      });
      expect(await screen.findByText('Pedidos')).toBeInTheDocument();
    });

    it('con una versión desactualizada pide solo ese texto', async function () {
      const iniciarSesionCentral = vi
        .fn()
        .mockRejectedValueOnce(pendientes('Faltan aceptaciones.', [TERMINOS]))
        .mockResolvedValueOnce('completo');
      const usuario = userEvent.setup();
      renderizar(crearSesion({ iniciarSesionCentral }));
      await completarYEnviar();

      await usuario.click(await screen.findByLabelText('Acepto los términos y condiciones'));
      expect(screen.getAllByRole('checkbox')).toHaveLength(1);
      await usuario.click(screen.getByRole('button', { name: 'Aceptar y continuar' }));
      expect(iniciarSesionCentral).toHaveBeenLastCalledWith('bodega', 'ana@prueba.co', 'clave', {
        terminos: 'prueba-1',
      });
    });

    it('si los textos cambian al aceptar, muestra el aviso y las casillas sin marcar', async function () {
      const iniciarSesionCentral = vi
        .fn()
        .mockRejectedValueOnce(pendientes('Faltan aceptaciones.', [TERMINOS]))
        .mockRejectedValueOnce(
          pendientes('Los textos cambiaron.', [{ ...TERMINOS, version: 'prueba-2' }]),
        );
      const usuario = userEvent.setup();
      renderizar(crearSesion({ iniciarSesionCentral }));
      await completarYEnviar();

      await usuario.click(await screen.findByLabelText('Acepto los términos y condiciones'));
      await usuario.click(screen.getByRole('button', { name: 'Aceptar y continuar' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('Los textos cambiaron.');
      expect(screen.getByLabelText('Acepto los términos y condiciones')).not.toBeChecked();
    });

    it('volver descarta la contraseña y no entra', async function () {
      const iniciarSesionCentral = vi
        .fn()
        .mockRejectedValueOnce(pendientes('Faltan aceptaciones.', [TERMINOS]));
      const usuario = userEvent.setup();
      renderizar(crearSesion({ iniciarSesionCentral }));
      await completarYEnviar();

      await usuario.click(await screen.findByRole('button', { name: 'Volver a iniciar sesión' }));
      expect(screen.getByLabelText('Contraseña')).toHaveValue('');
      expect(iniciarSesionCentral).toHaveBeenCalledTimes(1);
    });
  });
});
