import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { ErrorApi } from '../../api/cliente';
import { listarRoles } from '../../api/roles';
import { crearRolPrueba, ROLES_PRUEBA } from '../../pruebas/roles';
import { PaginaRoles } from './PaginaRoles';

vi.mock('../../api/roles', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/roles')>();
  return { ...original, listarRoles: vi.fn() };
});

const listarRolesSimulado = vi.mocked(listarRoles);

function renderizar(ruta: string | { pathname: string; state: unknown } = '/usuarios/roles') {
  const clienteConsultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const enrutador = createMemoryRouter(
    [
      { path: '/usuarios/roles', Component: PaginaRoles },
      {
        path: '/usuarios/roles/:id',
        Component: function () {
          return <p>Detalle del rol</p>;
        },
      },
    ],
    { initialEntries: [ruta] },
  );
  render(
    <QueryClientProvider client={clienteConsultas}>
      <RouterProvider router={enrutador} />
    </QueryClientProvider>,
  );
}

describe('PaginaRoles', function () {
  beforeEach(function () {
    listarRolesSimulado.mockReset();
    listarRolesSimulado.mockResolvedValue(ROLES_PRUEBA);
  });

  it('lista los roles con su clase, permisos y usuarios, y marca los protegidos', async function () {
    listarRolesSimulado.mockResolvedValue([
      ROLES_PRUEBA[0],
      crearRolPrueba({ usuariosActivos: 2, usuariosInactivos: 1 }),
    ]);
    renderizar();

    const tarjetaDueno = (
      await screen.findByRole('heading', { name: 'Administrador de la empresa' })
    ).closest('li') as HTMLElement;
    const tarjetaEmpleado = screen
      .getByRole('heading', { name: 'Bodega nocturna' })
      .closest('li') as HTMLElement;

    expect(
      within(tarjetaDueno).getByText('Rol protegido: no se puede eliminar'),
    ).toBeInTheDocument();
    expect(within(tarjetaEmpleado).getByText('Empleado')).toBeInTheDocument();
    expect(
      within(tarjetaEmpleado).getByText('2 permisos · 2 usuarios activos · 1 inactivo'),
    ).toBeInTheDocument();
    expect(within(tarjetaEmpleado).queryByText(/Rol protegido/)).not.toBeInTheDocument();
  });

  it('cada rol lleva a su edición', async function () {
    renderizar();

    await userEvent.click(
      await screen.findByRole('link', { name: 'Editar el rol Bodega nocturna' }),
    );

    expect(await screen.findByText('Detalle del rol')).toBeInTheDocument();
  });

  it('ofrece crear un rol', async function () {
    renderizar();

    expect(await screen.findByRole('link', { name: 'Crear rol' })).toHaveAttribute(
      'href',
      '/usuarios/roles/nuevo',
    );
  });

  it('muestra el error y Reintentar vuelve a consultar', async function () {
    listarRolesSimulado.mockRejectedValueOnce(new ErrorApi(500, ['No pudimos cargar los roles']));
    renderizar();

    expect(await screen.findByText('No pudimos cargar los roles')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('heading', { name: 'Bodega nocturna' })).toBeInTheDocument();
  });

  it('muestra el aviso recibido al volver de crear o eliminar', async function () {
    renderizar({ pathname: '/usuarios/roles', state: { aviso: 'Rol «Bodega» eliminado' } });

    expect(await screen.findByText('Rol «Bodega» eliminado')).toBeInTheDocument();
  });
});
