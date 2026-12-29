import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import {
  consultarDisponibilidadGoogle,
  iniciarEntradaGoogle,
  iniciarRegistroGoogle,
} from '../api/google';
import { ErrorApi } from '../api/cliente';
import { iniciarSesionOperador, obtenerSesionOperador } from '../api/soporte';
import { crearSesion } from '../pruebas/sesion';
import { ContextoSesion } from '../sesion/contexto';
import { irAGoogle } from '../sesion/intentoGoogle';
import { PaginaIniciarSesion } from './PaginaIniciarSesion';

vi.mock('../api/google', { spy: true });
vi.mock('../api/soporte', { spy: true });
vi.mock('../sesion/intentoGoogle', { spy: true });

const CORREO = 'ana@correo.co';
const CLAVE_TIENDA = 'almacenity.tienda';

function renderizar(ruta = '/iniciar-sesion') {
  const sesion = crearSesion();
  vi.mocked(sesion.iniciarSesionCentral).mockResolvedValue('completo');
  const enrutador = createMemoryRouter(
    [
      { path: '/iniciar-sesion', Component: PaginaIniciarSesion },
      {
        path: '*',
        Component: function () {
          return <p>Otra página</p>;
        },
      },
    ],
    { initialEntries: [ruta] },
  );
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <ContextoSesion value={sesion}>
        <RouterProvider router={enrutador} />
      </ContextoSesion>
    </QueryClientProvider>,
  );
  return { enrutador, sesion, usuario: userEvent.setup() };
}

async function entrarCon(
  usuario: ReturnType<typeof userEvent.setup>,
  etiqueta: string,
  identificador: string,
) {
  await usuario.type(screen.getByLabelText(etiqueta), identificador);
  await usuario.type(screen.getByLabelText('Contraseña'), 'clave-larga');
  await usuario.click(screen.getByRole('button', { name: 'Ingresar' }));
}

describe('PaginaIniciarSesion', function () {
  beforeEach(function () {
    vi.resetAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    vi.mocked(consultarDisponibilidadGoogle).mockResolvedValue({ disponible: true });
  });

  it('muestra en la ruta única el formulario para empresas y operadores', function () {
    renderizar('/iniciar-sesion?destino=%2Fplataforma');

    expect(screen.getByLabelText('Usuario de empresa o correo de operador')).toHaveAttribute(
      'placeholder',
      'usuario@empresa',
    );
    expect(screen.queryByText(/Tienda:/)).not.toBeInTheDocument();
  });

  it('desde una tienda, el correo entra en esa empresa y no como operador', async function () {
    const { sesion, usuario } = renderizar('/iniciar-sesion?empresa=supertoys');

    await entrarCon(usuario, 'Correo', CORREO);

    expect(await screen.findByText('Otra página')).toBeInTheDocument();
    expect(sesion.iniciarSesionCentral).toHaveBeenCalledExactlyOnceWith(
      'supertoys',
      CORREO,
      'clave-larga',
      undefined,
    );
    expect(iniciarSesionOperador).not.toHaveBeenCalled();
  });

  it('recuerda la tienda del cliente sin el parámetro y permite usar otra cuenta', async function () {
    localStorage.setItem(CLAVE_TIENDA, 'supertoys');
    vi.mocked(iniciarSesionOperador).mockResolvedValue({});
    vi.mocked(obtenerSesionOperador).mockRejectedValue(new ErrorApi(401, ['Sin sesión']));
    const { sesion, usuario } = renderizar();

    expect(screen.getByText('supertoys')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Olvidé mi contraseña' })).toHaveAttribute(
      'href',
      '/olvide-mi-contrasena?empresa=supertoys',
    );
    await usuario.click(screen.getByRole('button', { name: 'Usar otra cuenta' }));
    expect(localStorage.getItem(CLAVE_TIENDA)).toBeNull();

    await entrarCon(usuario, 'Usuario de empresa o correo de operador', CORREO);
    await waitFor(function () {
      expect(iniciarSesionOperador).toHaveBeenCalledWith(CORREO, 'clave-larga');
    });
    expect(sesion.iniciarSesionCentral).not.toHaveBeenCalled();
  });

  it('usuario@empresa usa la empresa escrita aunque haya una tienda', async function () {
    const { sesion, usuario } = renderizar('/iniciar-sesion?empresa=supertoys');

    await entrarCon(usuario, 'Correo', 'sofia@casahogar');

    expect(sesion.iniciarSesionCentral).toHaveBeenCalledExactlyOnceWith(
      '',
      'sofia@casahogar',
      'clave-larga',
      undefined,
    );
  });

  it('con Google en varias empresas exige elegir una y entra en ella', async function () {
    vi.mocked(iniciarEntradaGoogle).mockResolvedValue({ url: 'https://google.test', intento: 'i' });
    vi.mocked(irAGoogle).mockReturnValue(undefined);
    const { usuario } = renderizar('/iniciar-sesion?google=empresa');

    const boton = await screen.findByRole('button', { name: 'Continuar con Google' });
    expect(boton).toBeDisabled();
    await usuario.type(
      screen.getByLabelText('Usuario de empresa o correo de operador'),
      '@CasaHogar',
    );
    await waitFor(function () {
      expect(boton).toBeEnabled();
    });
    await usuario.click(boton);

    await waitFor(function () {
      expect(iniciarEntradaGoogle).toHaveBeenCalledExactlyOnceWith('casahogar');
    });
    expect(irAGoogle).toHaveBeenCalledWith(
      'https://google.test',
      expect.objectContaining({ codigoEmpresa: 'casahogar' }),
    );
    expect(iniciarRegistroGoogle).not.toHaveBeenCalled();
  });

  it('explica que la cuenta de Google fue rechazada', function () {
    renderizar('/iniciar-sesion?google=rechazado');

    expect(screen.getByRole('alert')).toHaveTextContent(
      'No se pudo iniciar sesión con esa cuenta de Google.',
    );
  });
});
