import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { SesionPropia } from '@almacenity/tipos';
import { cerrarOtrasSesiones, cerrarSesionPropia, listarSesionesPropias } from '../api/sesiones';
import { crearSesion } from '../pruebas/sesion';
import { ContextoSesion, type ValorSesion } from '../sesion/contexto';
import { PaginaMisSesiones } from './PaginaMisSesiones';

vi.mock('../api/sesiones', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../api/sesiones')>();
  return {
    ...original,
    listarSesionesPropias: vi.fn(),
    cerrarSesionPropia: vi.fn(),
    cerrarOtrasSesiones: vi.fn(),
  };
});

const listarSimulado = vi.mocked(listarSesionesPropias);
const cerrarSimulado = vi.mocked(cerrarSesionPropia);
const cerrarOtrasSimulado = vi.mocked(cerrarOtrasSesiones);

const SESIONES: SesionPropia[] = [
  {
    id: 1,
    descripcion: 'Chrome en Android',
    creadaEn: '2026-12-03T13:00:00.000Z',
    ultimaActividadEn: '2026-12-03T14:00:00.000Z',
    venceEn: '2026-12-04T01:00:00.000Z',
    actual: true,
  },
  {
    id: 2,
    descripcion: null,
    creadaEn: '2026-12-03T12:00:00.000Z',
    ultimaActividadEn: '2026-12-03T12:30:00.000Z',
    venceEn: '2026-12-04T00:00:00.000Z',
    actual: false,
  },
];

function renderizar(sesion: ValorSesion) {
  const enrutador = createMemoryRouter(
    [
      { path: '/mis-sesiones', Component: PaginaMisSesiones },
      {
        path: '/iniciar-sesion',
        Component: function () {
          return <p>Entrar</p>;
        },
      },
    ],
    { initialEntries: ['/mis-sesiones'] },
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
}

describe('PaginaMisSesiones', function () {
  beforeEach(function () {
    listarSimulado.mockReset();
    cerrarSimulado.mockReset();
    cerrarOtrasSimulado.mockReset();
  });

  it('lista las sesiones abiertas y marca la actual', async function () {
    listarSimulado.mockResolvedValue(SESIONES);
    renderizar(crearSesion({ sesionCentral: true }));

    const lista = await screen.findByRole('list');
    const tarjetas = within(lista).getAllByRole('listitem');
    expect(tarjetas).toHaveLength(2);
    expect(within(tarjetas[0]).getByText('Chrome en Android')).toBeInTheDocument();
    expect(within(tarjetas[0]).getByText('Esta sesión')).toBeInTheDocument();
    expect(within(tarjetas[1]).getByText('Navegador sin identificar')).toBeInTheDocument();
    expect(within(tarjetas[1]).queryByText('Esta sesión')).not.toBeInTheDocument();
    expect(screen.getByText(/Tienes 2 sesiones abiertas/)).toBeInTheDocument();
  });

  it('cierra otra sesión y recarga la lista', async function () {
    listarSimulado.mockResolvedValueOnce(SESIONES).mockResolvedValueOnce([SESIONES[0]]);
    cerrarSimulado.mockResolvedValue(undefined);
    renderizar(crearSesion({ sesionCentral: true }));

    await userEvent.click(
      await screen.findByRole('button', { name: 'Cerrar la sesión de Navegador sin identificar' }),
    );

    expect(cerrarSimulado).toHaveBeenCalledWith(2);
    expect(await screen.findByText(/Tienes 1 sesión abierta/)).toBeInTheDocument();
  });

  it('al cerrar la sesión actual sale y vuelve al acceso único', async function () {
    listarSimulado.mockResolvedValue(SESIONES);
    cerrarSimulado.mockResolvedValue(undefined);
    const cerrarSesion = vi.fn();
    renderizar(crearSesion({ sesionCentral: true, cerrarSesion }));

    await userEvent.click(
      await screen.findByRole('button', {
        name: 'Cerrar la sesión de Chrome en Android (esta sesión)',
      }),
    );

    expect(cerrarSimulado).toHaveBeenCalledWith(1);
    expect(cerrarSesion).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('Entrar')).toBeInTheDocument();
  });

  it('cierra las demás sesiones e informa cuántas', async function () {
    listarSimulado.mockResolvedValueOnce(SESIONES).mockResolvedValueOnce([SESIONES[0]]);
    cerrarOtrasSimulado.mockResolvedValue({ cerradas: 1 });
    renderizar(crearSesion({ sesionCentral: true }));

    await userEvent.click(await screen.findByRole('button', { name: 'Cerrar las demás' }));

    expect(await screen.findByText('Se cerró 1 sesión.')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Cerrar las demás' })).toBeDisabled();
  });

  it('en una pestaña con el inicio de sesión heredado no consulta sesiones', function () {
    renderizar(crearSesion({ sesionCentral: false }));

    expect(screen.getByText(/usa el inicio de sesión anterior/)).toBeInTheDocument();
    expect(listarSimulado).not.toHaveBeenCalled();
  });
});
