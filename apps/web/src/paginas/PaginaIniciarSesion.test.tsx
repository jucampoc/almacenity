import type { EstadoCompraCentral } from '@almacenity/tipos';
import { obtenerConfiguracionPublica } from '../api/configuracion';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { CODIGO_EMPRESA_SUSPENDIDA, MENSAJE_EMPRESA_SUSPENDIDA } from '@almacenity/tipos';
import { ErrorApi } from '../api/cliente';
import { crearSesion } from '../pruebas/sesion';
import type { EstadoInicioSesion } from '../rutas/navegacion';
import { ContextoSesion, type ValorSesion } from '../sesion/contexto';
import { PaginaIniciarSesion } from './PaginaIniciarSesion';

vi.mock('../api/configuracion', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../api/configuracion')>();
  return { ...original, obtenerConfiguracionPublica: vi.fn() };
});

function renderizar(
  sesion: ValorSesion,
  estado: EstadoInicioSesion | null = { origen: '/inventario' },
) {
  const enrutador = createMemoryRouter(
    [
      { path: '/iniciar-sesion', Component: PaginaIniciarSesion },
      {
        path: '/registro',
        Component: function () {
          return <p>Registro</p>;
        },
      },
      {
        path: '/inventario',
        Component: function () {
          return <p>Inventario</p>;
        },
      },
      {
        path: '/',
        Component: function () {
          return <p>Inicio</p>;
        },
      },
    ],
    { initialEntries: [{ pathname: '/iniciar-sesion', state: estado }] },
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
  return enrutador;
}

async function completarYEnviar() {
  const usuario = userEvent.setup();
  await usuario.type(screen.getByLabelText('Teléfono'), '3000000001');
  await usuario.type(screen.getByLabelText('Contraseña'), 'clave');
  await usuario.click(screen.getByRole('button', { name: 'Ingresar' }));
}

function configurarCompra(compraCentral: EstadoCompraCentral) {
  vi.mocked(obtenerConfiguracionPublica).mockResolvedValue({
    whatsappBodega: null,
    comprasDisponibles: true,
    compraCentral,
  });
}

beforeEach(function () {
  configurarCompra('no_configurada');
});

describe('PaginaIniciarSesion', function () {
  it('navega a la ruta de origen al iniciar sesión', async function () {
    const iniciarSesion = vi.fn().mockResolvedValue(undefined);
    renderizar(crearSesion({ iniciarSesion }));

    await completarYEnviar();

    expect(await screen.findByText('Inventario')).toBeInTheDocument();
    expect(iniciarSesion).toHaveBeenCalledWith('3000000001', 'clave');
  });

  it('muestra y oculta la contraseña sin iniciar sesión', async function () {
    const iniciarSesion = vi.fn().mockResolvedValue(undefined);
    const usuario = userEvent.setup();
    renderizar(crearSesion({ iniciarSesion }));
    const campo = screen.getByLabelText('Contraseña');
    await usuario.type(campo, 'clave');
    expect(campo).toHaveAttribute('type', 'password');

    await usuario.click(screen.getByRole('button', { name: 'Mostrar contraseña' }));
    expect(campo).toHaveAttribute('type', 'text');
    expect(campo).toHaveValue('clave');

    await usuario.click(screen.getByRole('button', { name: 'Ocultar contraseña' }));
    expect(campo).toHaveAttribute('type', 'password');
    expect(iniciarSesion).not.toHaveBeenCalled();
  });

  it('muestra los mensajes de un ErrorApi', async function () {
    const iniciarSesion = vi
      .fn()
      .mockRejectedValue(new ErrorApi(400, ['El teléfono es obligatorio', 'Otro mensaje']));
    renderizar(crearSesion({ iniciarSesion }));

    await completarYEnviar();

    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent('El teléfono es obligatorio');
    expect(alerta).toHaveTextContent('Otro mensaje');
    expect(screen.getByRole('button', { name: 'Ingresar' })).toBeEnabled();
  });

  it('muestra el mensaje de empresa suspendida cuando la API lo rechaza (15k)', async function () {
    const iniciarSesion = vi.fn().mockRejectedValue(
      new ErrorApi(403, [MENSAJE_EMPRESA_SUSPENDIDA], {
        statusCode: 403,
        message: MENSAJE_EMPRESA_SUSPENDIDA,
        codigo: CODIGO_EMPRESA_SUSPENDIDA,
      }),
    );
    renderizar(crearSesion({ iniciarSesion }));

    await completarYEnviar();

    expect(await screen.findByRole('alert')).toHaveTextContent(MENSAJE_EMPRESA_SUSPENDIDA);
    expect(screen.getByRole('button', { name: 'Ingresar' })).toBeEnabled();
  });

  it('muestra el mensaje de conexión ante un error de red', async function () {
    const iniciarSesion = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    renderizar(crearSesion({ iniciarSesion }));

    await completarYEnviar();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se pudo conectar con el servidor',
    );
  });

  it('deshabilita el botón y muestra "Ingresando…" mientras espera', async function () {
    let resolver: () => void = function () {};
    const iniciarSesion = vi.fn().mockReturnValue(
      new Promise<void>(function (resolverPromesa) {
        resolver = resolverPromesa;
      }),
    );
    renderizar(crearSesion({ iniciarSesion }));

    await completarYEnviar();

    const boton = screen.getByRole('button', { name: 'Ingresando…' });
    expect(boton).toBeDisabled();
    resolver();
    expect(await screen.findByText('Inventario')).toBeInTheDocument();
  });

  it('redirige a "/" si ya hay sesión', async function () {
    renderizar(crearSesion({ usuario: { id: 1, nombre: 'Dueño', rolPredeterminado: 'dueno' } }));

    expect(await screen.findByText('Inicio')).toBeInTheDocument();
  });

  it('"Créala" lleva al registro conservando el origen', async function () {
    const usuario = userEvent.setup();
    const enrutador = renderizar(crearSesion());

    await usuario.click(await screen.findByRole('link', { name: 'Créala' }));

    expect(await screen.findByText('Registro')).toBeInTheDocument();
    expect(enrutador.state.location.state).toEqual({ origen: '/inventario' });
  });

  it('"Créala" sin origen lleva al registro sin estado', async function () {
    const usuario = userEvent.setup();
    const enrutador = renderizar(crearSesion(), null);

    await usuario.click(await screen.findByRole('link', { name: 'Créala' }));

    expect(enrutador.state.location.pathname).toBe('/registro');
    expect(enrutador.state.location.state).toBeNull();
  });

  it.each(['disponible', 'no_disponible'] as const)(
    'con la compra central %s no ofrece el registro heredado (D169)',
    async function (estado) {
      configurarCompra(estado);
      renderizar(crearSesion());

      await waitFor(function () {
        expect(obtenerConfiguracionPublica).toHaveBeenCalled();
      });
      expect(screen.queryByRole('link', { name: 'Créala' })).not.toBeInTheDocument();
    },
  );

  it('precarga el teléfono recibido en el estado de navegación', async function () {
    const iniciarSesion = vi.fn().mockResolvedValue(undefined);
    renderizar(crearSesion({ iniciarSesion }), { origen: '/inventario', telefono: '3101234567' });

    expect(screen.getByLabelText('Teléfono')).toHaveValue('3101234567');
    const usuario = userEvent.setup();
    await usuario.type(screen.getByLabelText('Contraseña'), 'clave');
    await usuario.click(screen.getByRole('button', { name: 'Ingresar' }));

    expect(iniciarSesion).toHaveBeenCalledWith('3101234567', 'clave');
    expect(await screen.findByText('Inventario')).toBeInTheDocument();
  });
});
