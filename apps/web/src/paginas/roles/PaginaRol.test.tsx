import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router';
import type { RolEmpresa } from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import {
  actualizarRol,
  crearRol,
  eliminarRol,
  obtenerCatalogoPermisos,
  obtenerRol,
} from '../../api/roles';
import { CATALOGO_PRUEBA, crearRolPrueba, ROLES_PRUEBA } from '../../pruebas/roles';
import type { EstadoConAviso } from '../../utilidades/navegacion';
import { PaginaRol } from './PaginaRol';

vi.mock('../../api/roles', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/roles')>();
  return {
    ...original,
    obtenerRol: vi.fn(),
    crearRol: vi.fn(),
    actualizarRol: vi.fn(),
    eliminarRol: vi.fn(),
    obtenerCatalogoPermisos: vi.fn(),
  };
});

const obtenerRolSimulado = vi.mocked(obtenerRol);
const crearRolSimulado = vi.mocked(crearRol);
const actualizarRolSimulado = vi.mocked(actualizarRol);
const eliminarRolSimulado = vi.mocked(eliminarRol);
const catalogoSimulado = vi.mocked(obtenerCatalogoPermisos);

const DUENO = ROLES_PRUEBA[0];
const CLIENTE = ROLES_PRUEBA[4];

function ListaRoles() {
  const estado = useLocation().state as EstadoConAviso | null;
  return <p>Lista de roles: {estado?.aviso ?? 'sin aviso'}</p>;
}

function renderizar(ruta = '/usuarios/roles/6') {
  const clienteConsultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const enrutador = createMemoryRouter(
    [
      { path: '/usuarios/roles', Component: ListaRoles },
      { path: '/usuarios/roles/nuevo', Component: PaginaRol },
      { path: '/usuarios/roles/:id', Component: PaginaRol },
    ],
    { initialEntries: [ruta] },
  );
  render(
    <QueryClientProvider client={clienteConsultas}>
      <RouterProvider router={enrutador} />
    </QueryClientProvider>,
  );
}

function casilla(nombre: string): HTMLInputElement {
  return screen.getByRole('checkbox', { name: new RegExp(`^${nombre}`) });
}

function botonGuardar() {
  return screen.getByRole('button', { name: 'Guardar cambios' });
}

describe('PaginaRol', function () {
  beforeEach(function () {
    obtenerRolSimulado.mockReset();
    crearRolSimulado.mockReset();
    actualizarRolSimulado.mockReset();
    eliminarRolSimulado.mockReset();
    catalogoSimulado.mockReset();
    catalogoSimulado.mockResolvedValue(CATALOGO_PRUEBA);
    obtenerRolSimulado.mockResolvedValue(crearRolPrueba());
    actualizarRolSimulado.mockImplementation(function (id, solicitud) {
      return Promise.resolve(
        crearRolPrueba({
          id,
          nombre: solicitud.nombre ?? 'Bodega nocturna',
          permisos: (solicitud.permisos ?? [
            'productos.ver',
            'alertas.ver',
          ]) as RolEmpresa['permisos'],
          version: '2026-11-21T10:00:00.000Z',
        }),
      );
    });
  });

  describe('crear', function () {
    it('un rol nuevo de empleado solo ofrece permisos de negocio, incluidos reportes, auditoría y costos', async function () {
      renderizar('/usuarios/roles/nuevo');

      expect(await screen.findByLabelText('Nombre del rol')).toHaveValue('');
      expect(screen.getByRole('heading', { name: 'Crear rol' })).toBeInTheDocument();
      for (const nombre of [
        'Ver reportes',
        'Ver auditoría',
        'Ver costos',
        'Ver productos y categorías',
      ]) {
        expect(casilla(nombre)).toBeEnabled();
      }
      for (const nombre of [
        'Gestionar usuarios',
        'Administrar roles',
        'Administrar permisos',
        'Ver mis pedidos',
      ]) {
        expect(
          screen.queryByRole('checkbox', { name: new RegExp(`^${nombre}`) }),
        ).not.toBeInTheDocument();
      }
      expect(
        screen.getByText(/exclusivos del rol Administrador de la empresa/),
      ).toBeInTheDocument();
    });

    it('crea el rol con su nombre y permisos y vuelve a la lista con el aviso', async function () {
      crearRolSimulado.mockResolvedValue(crearRolPrueba({ id: 9, nombre: 'Auditor' }));
      const usuario = userEvent.setup();
      renderizar('/usuarios/roles/nuevo');

      await usuario.type(await screen.findByLabelText('Nombre del rol'), 'Auditor');
      await usuario.click(casilla('Ver reportes'));
      await usuario.click(casilla('Ver auditoría'));
      await usuario.click(screen.getByRole('button', { name: 'Crear rol' }));

      expect(await screen.findByText('Lista de roles: Rol «Auditor» creado')).toBeInTheDocument();
      expect(crearRolSimulado).toHaveBeenCalledWith({
        nombre: 'Auditor',
        permisos: ['reportes.ver', 'auditoria.ver'],
      });
    });

    it('un nombre repetido muestra el 409 y conserva lo elegido', async function () {
      crearRolSimulado.mockRejectedValue(new ErrorApi(409, ['Ya existe un rol con ese nombre']));
      const usuario = userEvent.setup();
      renderizar('/usuarios/roles/nuevo');

      await usuario.type(await screen.findByLabelText('Nombre del rol'), 'Encargada');
      await usuario.click(casilla('Ver reportes'));
      await usuario.click(screen.getByRole('button', { name: 'Crear rol' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('Ya existe un rol con ese nombre');
      expect(screen.getByLabelText('Nombre del rol')).toHaveValue('Encargada');
      expect(casilla('Ver reportes')).toBeChecked();
    });
  });

  describe('editar', function () {
    it('cambia los permisos con la versión esperada y confirma', async function () {
      const usuario = userEvent.setup();
      renderizar();

      expect(await screen.findByLabelText('Nombre del rol')).toHaveValue('Bodega nocturna');
      expect(botonGuardar()).toBeDisabled();
      await usuario.click(casilla('Ver alertas de stock'));
      await usuario.click(casilla('Ver costos'));
      await usuario.click(botonGuardar());

      expect(actualizarRolSimulado).toHaveBeenCalledWith(6, {
        versionEsperada: '2026-11-20T10:00:00.000Z',
        permisos: ['productos.ver', 'costos.ver'],
      });
      expect(await screen.findByText('Cambios guardados')).toBeInTheDocument();
      expect(botonGuardar()).toBeDisabled();
    });

    it('el Dueño conserva gestionar usuarios y administrar roles, y se puede renombrar', async function () {
      obtenerRolSimulado.mockResolvedValue(DUENO);
      const usuario = userEvent.setup();
      renderizar('/usuarios/roles/1');

      const nombre = await screen.findByLabelText('Nombre del rol');
      expect(casilla('Gestionar usuarios')).toBeChecked();
      expect(casilla('Gestionar usuarios')).toBeDisabled();
      expect(casilla('Administrar roles')).toBeDisabled();
      expect(screen.getAllByText('Siempre incluido')).toHaveLength(2);
      expect(
        screen.getByText(/El rol Administrador de la empresa siempre conserva/),
      ).toBeInTheDocument();

      await usuario.clear(nombre);
      await usuario.type(nombre, 'Propietario');
      await usuario.click(casilla('Ver reportes'));
      await usuario.click(botonGuardar());

      const [, solicitud] = actualizarRolSimulado.mock.calls[0];
      expect(solicitud.nombre).toBe('Propietario');
      expect(solicitud.permisos).toEqual(
        expect.arrayContaining(['usuarios.gestionar', 'roles.administrar']),
      );
      expect(solicitud.permisos).not.toContain('reportes.ver');
    });

    it('el Cliente solo cambia de nombre: sus permisos son fijos', async function () {
      obtenerRolSimulado.mockResolvedValue(CLIENTE);
      const usuario = userEvent.setup();
      renderizar('/usuarios/roles/5');

      const nombre = await screen.findByLabelText('Nombre del rol');
      for (const permiso of [
        'Hacer pedidos propios',
        'Ver mis pedidos',
        'Editar y cancelar mis pedidos',
      ]) {
        expect(casilla(permiso)).toBeChecked();
        expect(casilla(permiso)).toBeDisabled();
      }
      expect(screen.getAllByRole('checkbox')).toHaveLength(3);
      expect(
        screen.getByText(/El rol Cliente tiene exactamente estos permisos/),
      ).toBeInTheDocument();

      await usuario.clear(nombre);
      await usuario.type(nombre, 'Tienda');
      await usuario.click(botonGuardar());

      expect(actualizarRolSimulado).toHaveBeenCalledWith(5, {
        versionEsperada: CLIENTE.version,
        nombre: 'Tienda',
      });
    });

    it('un conflicto de versión conserva lo editado y permite guardar sobre la versión nueva', async function () {
      actualizarRolSimulado.mockRejectedValueOnce(
        new ErrorApi(409, ['El rol cambió mientras lo editabas. Vuelve a cargarlo.'], {
          message: 'El rol cambió mientras lo editabas. Vuelve a cargarlo.',
          version: '2026-11-22T08:00:00.000Z',
        }),
      );
      const usuario = userEvent.setup();
      renderizar();

      await screen.findByLabelText('Nombre del rol');
      await usuario.click(casilla('Ver costos'));
      await usuario.click(botonGuardar());

      const aviso = await screen.findByRole('alert');
      expect(aviso).toHaveTextContent('Alguien cambió este rol mientras lo editabas');
      expect(casilla('Ver costos')).toBeChecked();

      await usuario.click(within(aviso).getByRole('button', { name: 'Guardar mis cambios' }));

      expect(actualizarRolSimulado).toHaveBeenLastCalledWith(6, {
        versionEsperada: '2026-11-22T08:00:00.000Z',
        permisos: ['productos.ver', 'costos.ver', 'alertas.ver'],
      });
      expect(await screen.findByText('Cambios guardados')).toBeInTheDocument();
    });

    it('en un conflicto, descartar carga la versión actual del rol', async function () {
      actualizarRolSimulado.mockRejectedValueOnce(
        new ErrorApi(409, ['El rol cambió'], { version: '2026-11-22T08:00:00.000Z' }),
      );
      const usuario = userEvent.setup();
      renderizar();

      await screen.findByLabelText('Nombre del rol');
      await usuario.click(casilla('Ver costos'));
      await usuario.click(botonGuardar());
      obtenerRolSimulado.mockResolvedValue(
        crearRolPrueba({
          permisos: ['productos.ver', 'reportes.ver'],
          version: '2026-11-22T08:00:00.000Z',
        }),
      );
      await usuario.click(
        await screen.findByRole('button', { name: 'Descartar y ver la versión actual' }),
      );

      expect(await screen.findByRole('checkbox', { name: /^Ver reportes/ })).toBeChecked();
      expect(casilla('Ver costos')).not.toBeChecked();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('un 400 muestra el mensaje y conserva lo editado', async function () {
      actualizarRolSimulado.mockRejectedValueOnce(
        new ErrorApi(400, ['Estos permisos no se pueden asignar a este rol: usuarios.gestionar']),
      );
      const usuario = userEvent.setup();
      renderizar();

      await screen.findByLabelText('Nombre del rol');
      await usuario.click(casilla('Ver costos'));
      await usuario.click(botonGuardar());

      expect(await screen.findByRole('alert')).toHaveTextContent('no se pueden asignar');
      expect(casilla('Ver costos')).toBeChecked();
    });

    it('si el rol desapareció al guardar avisa y ofrece volver', async function () {
      actualizarRolSimulado.mockRejectedValueOnce(new ErrorApi(404, ['El rol no existe']));
      const usuario = userEvent.setup();
      renderizar();

      await screen.findByLabelText('Nombre del rol');
      await usuario.click(casilla('Ver costos'));
      await usuario.click(botonGuardar());

      expect(await screen.findByText(/Este rol ya no existe en tu empresa/)).toBeInTheDocument();
      expect(casilla('Ver costos')).toBeChecked();
    });

    it('un rol de otra empresa o inexistente no se carga', async function () {
      obtenerRolSimulado.mockRejectedValue(new ErrorApi(404, ['El rol no existe']));
      renderizar('/usuarios/roles/99');

      expect(await screen.findByText('Este rol no existe en tu empresa.')).toBeInTheDocument();
      expect(screen.queryByLabelText('Nombre del rol')).not.toBeInTheDocument();
    });
  });

  describe('eliminar', function () {
    it('el Dueño y el Cliente no se pueden eliminar', async function () {
      obtenerRolSimulado.mockResolvedValue(DUENO);
      renderizar('/usuarios/roles/1');

      expect(
        await screen.findByText(
          'El rol Administrador de la empresa y el rol Cliente no se pueden eliminar.',
        ),
      ).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Eliminar rol' })).not.toBeInTheDocument();
    });

    it('un rol con usuarios asignados, aunque estén inactivos, no se puede eliminar', async function () {
      obtenerRolSimulado.mockResolvedValue(
        crearRolPrueba({ usuariosActivos: 0, usuariosInactivos: 1 }),
      );
      renderizar();

      expect(
        await screen.findByText(
          'Este rol tiene 1 usuario asignado, contando los inactivos. Asígnales otro rol antes de eliminarlo.',
        ),
      ).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Eliminar rol' })).not.toBeInTheDocument();
    });

    it('un rol sin usuarios se elimina tras confirmar', async function () {
      eliminarRolSimulado.mockResolvedValue(undefined);
      const usuario = userEvent.setup();
      renderizar();

      await usuario.click(await screen.findByRole('button', { name: 'Eliminar rol' }));
      const confirmacion = screen.getByRole('alertdialog');
      expect(confirmacion).toHaveTextContent('¿Eliminar el rol «Bodega nocturna»?');
      await usuario.click(within(confirmacion).getByRole('button', { name: 'Eliminar rol' }));

      expect(eliminarRolSimulado).toHaveBeenCalledWith(6);
      expect(
        await screen.findByText('Lista de roles: Rol «Bodega nocturna» eliminado'),
      ).toBeInTheDocument();
    });

    it('si alguien asignó el rol mientras tanto, muestra el 409 y vuelve a consultar el rol', async function () {
      eliminarRolSimulado.mockRejectedValue(
        new ErrorApi(409, [
          'El rol tiene 1 usuario asignado. Asígnales otro rol antes de eliminarlo.',
        ]),
      );
      const usuario = userEvent.setup();
      renderizar();

      await usuario.click(await screen.findByRole('button', { name: 'Eliminar rol' }));
      obtenerRolSimulado.mockResolvedValue(crearRolPrueba({ usuariosActivos: 1 }));
      await usuario.click(
        within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Eliminar rol' }),
      );

      expect(await screen.findByRole('alert')).toHaveTextContent('El rol tiene 1 usuario asignado');
      expect(await screen.findByText(/Este rol tiene 1 usuario asignado/)).toBeInTheDocument();
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });
  });
});
