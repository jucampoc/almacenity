import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { PerfilCliente, PaginaClientes as Pagina } from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import {
  desactivarCliente,
  listarClientes,
  listarClientesInactivos,
  obtenerCliente,
  reactivarCliente,
} from '../../api/ventas';
import { PaginaClientes } from './PaginaClientes';
import { PaginaEditarCliente } from './PaginaEditarCliente';
import { ContextoSesion } from '../../sesion/contexto';
import { crearSesion, type RolDePrueba } from '../../pruebas/sesion';

vi.mock('../../api/ventas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/ventas')>();
  return {
    ...original,
    listarClientes: vi.fn(),
    listarClientesInactivos: vi.fn(),
    reactivarCliente: vi.fn(),
    desactivarCliente: vi.fn(),
    obtenerCliente: vi.fn(),
  };
});

const listarSimulado = vi.mocked(listarClientes);
const listarInactivosSimulado = vi.mocked(listarClientesInactivos);
const reactivarSimulado = vi.mocked(reactivarCliente);
const desactivarSimulado = vi.mocked(desactivarCliente);
const obtenerSimulado = vi.mocked(obtenerCliente);

function cliente(id: number, nombre: string, cambios: Partial<PerfilCliente> = {}): PerfilCliente {
  return {
    id,
    nombre,
    telefono: `300000000${id}`,
    direccion: `Calle ${id}`,
    tieneCuenta: false,
    correoContacto: null,
    correoContactoVerificado: false,
    ...cambios,
  };
}

function pagina(clientes: PerfilCliente[]): Pagina {
  return { clientes, total: clientes.length, pagina: 1, porPagina: 20, totalPaginas: 1 };
}

function renderizar(ruta = '/clientes', rol: RolDePrueba = 'dueno') {
  const clienteConsultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const enrutador = createMemoryRouter(
    [
      { path: '/clientes', Component: PaginaClientes },
      { path: '/clientes/:id', Component: PaginaEditarCliente },
    ],
    { initialEntries: [ruta] },
  );
  render(
    <ContextoSesion
      value={crearSesion({ usuario: { id: 1, nombre: 'Actor', rolPredeterminado: rol } })}
    >
      <QueryClientProvider client={clienteConsultas}>
        <RouterProvider router={enrutador} />
      </QueryClientProvider>
    </ContextoSesion>,
  );
  return enrutador;
}

describe('PaginaClientes', function () {
  beforeEach(function () {
    listarSimulado.mockReset();
    listarInactivosSimulado.mockReset();
    reactivarSimulado.mockReset();
    listarSimulado.mockResolvedValue(pagina([cliente(1, 'Tienda Activa')]));
    listarInactivosSimulado.mockResolvedValue(pagina([cliente(2, 'Tienda Inactiva')]));
  });

  it('muestra los activos por defecto y los inactivos en su pestaña', async function () {
    const usuario = userEvent.setup();
    renderizar();

    expect(await screen.findByText('Tienda Activa')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Activos' })).toHaveAttribute('aria-selected', 'true');
    expect(listarInactivosSimulado).not.toHaveBeenCalled();

    await usuario.click(screen.getByRole('tab', { name: 'Inactivos' }));

    expect(await screen.findByText('Tienda Inactiva')).toBeInTheDocument();
    expect(listarInactivosSimulado).toHaveBeenCalledWith({ pagina: 1 });
    expect(screen.getByText(/conserva sus datos y su historial de pedidos/)).toBeInTheDocument();
  });

  it('reactiva un perfil inactivo y vuelve a consultar la lista', async function () {
    const usuario = userEvent.setup();
    reactivarSimulado.mockResolvedValue(undefined);
    renderizar();
    await usuario.click(await screen.findByRole('tab', { name: 'Inactivos' }));

    await usuario.click(await screen.findByRole('button', { name: 'Reactivar a Tienda Inactiva' }));

    expect(reactivarSimulado).toHaveBeenCalledWith(2);
    expect(await screen.findByText('Cliente «Tienda Inactiva» reactivado')).toBeInTheDocument();
    expect(listarInactivosSimulado).toHaveBeenCalledTimes(2);
  });

  it.each(['administrador_tienda', 'desarrollador'] as RolDePrueba[])(
    'con el rol %s muestra los inactivos sin el botón de reactivar (D157)',
    async function (rol) {
      const usuario = userEvent.setup();
      renderizar('/clientes', rol);
      await usuario.click(await screen.findByRole('tab', { name: 'Inactivos' }));

      expect(await screen.findByText('Tienda Inactiva')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Reactivar/ })).not.toBeInTheDocument();
      expect(
        screen.getByText(/Solo el Administrador de la empresa puede reactivarlo/),
      ).toBeInTheDocument();
    },
  );

  it('muestra el conflicto si otro perfil activo usa el teléfono', async function () {
    const usuario = userEvent.setup();
    reactivarSimulado.mockRejectedValue(
      new ErrorApi(409, ['Ya existe un cliente con ese teléfono']),
    );
    renderizar();
    await usuario.click(await screen.findByRole('tab', { name: 'Inactivos' }));

    await usuario.click(await screen.findByRole('button', { name: 'Reactivar a Tienda Inactiva' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Ya existe un cliente con ese teléfono',
    );
  });
});

describe('PaginaEditarCliente: desactivar', function () {
  beforeEach(function () {
    obtenerSimulado.mockReset();
    desactivarSimulado.mockReset();
    listarSimulado.mockReset();
    listarSimulado.mockResolvedValue(pagina([]));
  });

  it('pide confirmación, desactiva y vuelve a la lista con un aviso', async function () {
    const usuario = userEvent.setup();
    obtenerSimulado.mockResolvedValue(cliente(4, 'Tienda Cuatro', { tieneCuenta: true }));
    desactivarSimulado.mockResolvedValue(undefined);
    const enrutador = renderizar('/clientes/4');

    expect(
      await screen.findByText(
        /Su cuenta de acceso sigue funcionando: desactivar el perfil no la desactiva/,
      ),
    ).toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Desactivar perfil' }));
    expect(desactivarSimulado).not.toHaveBeenCalled();
    const confirmacion = screen.getByRole('alertdialog');
    expect(confirmacion).toHaveTextContent('¿Desactivar el perfil de Tienda Cuatro?');

    await usuario.click(
      within(confirmacion).getByRole('button', { name: 'Confirmar desactivación' }),
    );

    expect(desactivarSimulado).toHaveBeenCalledWith(4);
    expect(await screen.findByText('Cliente «Tienda Cuatro» desactivado')).toBeInTheDocument();
    expect(enrutador.state.location.pathname).toBe('/clientes');
  });

  it('cancelar la confirmación no desactiva', async function () {
    const usuario = userEvent.setup();
    obtenerSimulado.mockResolvedValue(cliente(4, 'Tienda Cuatro'));
    renderizar('/clientes/4');

    await usuario.click(await screen.findByRole('button', { name: 'Desactivar perfil' }));
    await usuario.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(desactivarSimulado).not.toHaveBeenCalled();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });
});
