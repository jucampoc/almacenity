import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { EmpresaPlataforma, EstadoSesionOperador } from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import * as api from '../../api/empresasPlataforma';
import * as soporte from '../../api/soporte';
import { rutas } from '../../rutas/enrutador';
import {
  PERMISO_EMPRESAS_CREAR,
  PERMISO_EMPRESAS_SUBDOMINIO,
  PERMISO_EMPRESAS_SUSPENDER,
  PERMISO_EMPRESAS_VER,
  PERMISO_VER,
} from './textos';

vi.mock('../../api/soporte', { spy: true });
vi.mock('../../api/empresasPlataforma', { spy: true });

const TODOS = [
  PERMISO_EMPRESAS_VER,
  PERMISO_EMPRESAS_CREAR,
  PERMISO_EMPRESAS_SUBDOMINIO,
  PERMISO_EMPRESAS_SUSPENDER,
];

const NORTE: EmpresaPlataforma = {
  id: 5,
  nombre: 'Bodega Norte',
  identificador: 'norte',
  subdominio: 'norte',
  codigoEmpresa: 'norte',
  interna: false,
  activa: true,
  estadoOperativo: 'activa',
  versionEstado: 2,
  creadoEn: '2026-12-01T15:00:00.000Z',
};
const SUR: EmpresaPlataforma = {
  ...NORTE,
  id: 6,
  nombre: 'Almacén Sur',
  identificador: 'sur',
  subdominio: 'sur',
  codigoEmpresa: null,
  estadoOperativo: 'suspendida',
  versionEstado: 1,
};

function sesionCon(permisos: string[]): EstadoSesionOperador {
  return {
    operador: { id: 1, nombre: 'Operadora', correo: 'operadora@prueba.co' },
    mfaCompletado: true,
    venceEn: '2026-12-10T23:00:00.000Z',
    permisos,
  };
}

function renderizar(ruta: string, permisos = TODOS) {
  vi.mocked(soporte.obtenerSesionOperador).mockResolvedValue(sesionCon(permisos));
  const enrutador = createMemoryRouter(rutas, { initialEntries: [ruta] });
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <RouterProvider router={enrutador} />
    </QueryClientProvider>,
  );
  return enrutador;
}

describe('Panel de empresas de la plataforma', function () {
  beforeEach(function () {
    vi.resetAllMocks();
    vi.mocked(api.listarEmpresas).mockResolvedValue([NORTE, SUR]);
    vi.mocked(api.obtenerEmpresa).mockImplementation(function (id) {
      return Promise.resolve(id === SUR.id ? SUR : NORTE);
    });
  });

  it('el inicio lleva a las empresas y cada tarjeta abre su gestión', async function () {
    const enrutador = renderizar('/plataforma');
    const enlaces = await screen.findAllByRole('link', { name: /^Gestionar / });
    expect(enrutador.state.location.pathname).toBe('/plataforma/empresas');
    expect(
      enlaces.map(function (enlace) {
        return enlace.getAttribute('aria-label');
      }),
    ).toEqual(['Gestionar Almacén Sur', 'Gestionar Bodega Norte']);
    expect(screen.getByText('Pendiente de asignar')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Reclamos' })).not.toBeInTheDocument();
    await userEvent.click(enlaces[0]);
    expect(await screen.findByRole('heading', { name: 'Almacén Sur', level: 1 })).toBeVisible();
    expect(enrutador.state.location.pathname).toBe('/plataforma/empresas/6');
    expect(api.obtenerEmpresa).toHaveBeenCalledWith(6);
  });

  it('busca por nombre y filtra por estado, y lo conserva en la dirección', async function () {
    const enrutador = renderizar('/plataforma/empresas');
    await screen.findByText('2 empresas');
    vi.mocked(api.listarEmpresas).mockResolvedValue([]);
    await userEvent.type(screen.getByLabelText('Buscar por nombre'), 'norte');
    await waitFor(function () {
      expect(api.listarEmpresas).toHaveBeenLastCalledWith('norte', '');
    });
    await userEvent.selectOptions(screen.getByLabelText('Estado'), 'suspendida');
    await waitFor(function () {
      expect(api.listarEmpresas).toHaveBeenLastCalledWith('norte', 'suspendida');
    });
    expect(await screen.findByText('Ninguna empresa coincide con los filtros.')).toBeVisible();
    expect(enrutador.state.location.search).toBe('?busqueda=norte&estado=suspendida');
  });

  it('pagina las listas largas y vuelve a la primera página al filtrar', async function () {
    vi.mocked(api.listarEmpresas).mockResolvedValue(
      Array.from({ length: 30 }, function (_, indice) {
        return {
          ...NORTE,
          id: indice + 1,
          nombre: `Empresa ${String(indice + 1).padStart(2, '0')}`,
        };
      }),
    );
    renderizar('/plataforma/empresas');
    expect(await screen.findAllByRole('link', { name: /^Gestionar / })).toHaveLength(24);
    await userEvent.click(screen.getByRole('button', { name: 'Página siguiente' }));
    expect(screen.getAllByRole('link', { name: /^Gestionar / })).toHaveLength(6);
    await userEvent.selectOptions(screen.getByLabelText('Estado'), 'activa');
    expect(await screen.findByText('Página 1 de 2')).toBeVisible();
  });

  it('muestra el error del listado y permite reintentar', async function () {
    vi.mocked(api.listarEmpresas).mockRejectedValueOnce(new ErrorApi(503, ['No disponible']));
    renderizar('/plataforma/empresas');
    await screen.findByText('No disponible');
    await userEvent.click(screen.getByRole('button', { name: /reintentar/i }));
    expect(await screen.findByText('2 empresas')).toBeVisible();
  });

  it('sin el permiso de ver no consulta empresas, ni con la dirección directa', async function () {
    for (const ruta of [
      '/plataforma/empresas',
      '/plataforma/empresas/5',
      '/plataforma/empresas/nueva',
    ]) {
      renderizar(ruta, [PERMISO_VER]);
    }
    await waitFor(function () {
      expect(
        screen.getAllByText('Tu cuenta de operador no tiene permiso para esta sección.'),
      ).toHaveLength(3);
    });
    expect(screen.queryByRole('link', { name: 'Empresas' })).not.toBeInTheDocument();
    expect(api.listarEmpresas).not.toHaveBeenCalled();
    expect(api.obtenerEmpresa).not.toHaveBeenCalled();
  });

  it('con solo el permiso de ver no ofrece ninguna acción', async function () {
    renderizar('/plataforma/empresas/5', [PERMISO_EMPRESAS_VER]);
    await screen.findByRole('heading', { name: 'Bodega Norte', level: 1 });
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.getByText(/no se pueden consultar desde la plataforma/)).toBeVisible();
  });

  it('la empresa interna no se suspende ni se le invita Administrador', async function () {
    vi.mocked(api.obtenerEmpresa).mockResolvedValue({ ...NORTE, interna: true });
    renderizar('/plataforma/empresas/5');
    expect(await screen.findByRole('heading', { name: 'Cambiar el subdominio' })).toBeVisible();
    expect(screen.queryByRole('heading', { name: /Suspender/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Invitar/ })).not.toBeInTheDocument();
  });

  it.each(['abc', '0', '1.5'])('con el identificador %s no consulta nada', async function (id) {
    renderizar(`/plataforma/empresas/${id}`);
    expect(await screen.findByText('La empresa no existe.')).toBeVisible();
    expect(api.obtenerEmpresa).not.toHaveBeenCalled();
  });

  it('una empresa inexistente lo indica', async function () {
    vi.mocked(api.obtenerEmpresa).mockRejectedValue(new ErrorApi(404, ['La empresa no existe.']));
    renderizar('/plataforma/empresas/99');
    expect(await screen.findByText('La empresa no existe.')).toBeVisible();
  });

  it('suspende con motivo, versión y clave, y muestra el estado nuevo', async function () {
    vi.mocked(api.suspenderEmpresa).mockImplementation(function () {
      vi.mocked(api.obtenerEmpresa).mockResolvedValue({
        ...NORTE,
        estadoOperativo: 'suspendida',
        versionEstado: 3,
      });
      return Promise.resolve({
        id: 5,
        estadoOperativo: 'suspendida',
        versionEstado: 3,
        repetido: false,
      });
    });
    renderizar('/plataforma/empresas/5');
    const boton = await screen.findByRole('button', { name: 'Suspender empresa' });
    expect(boton).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Motivo'), '  Pago vencido ');
    await userEvent.click(boton);
    expect(await screen.findByText('La empresa quedó suspendida.')).toBeVisible();
    expect(api.suspenderEmpresa).toHaveBeenCalledWith(5, {
      motivo: 'Pago vencido',
      versionEsperada: 2,
      claveIdempotencia: expect.stringMatching(/^[0-9a-f-]{36}$/) as string,
    });
    expect(screen.getByRole('button', { name: 'Reactivar empresa' })).toBeDisabled();
  });

  it('reintentar tras un fallo de red conserva la clave de la solicitud', async function () {
    vi.mocked(api.suspenderEmpresa).mockRejectedValue(new TypeError('sin red'));
    renderizar('/plataforma/empresas/5');
    await userEvent.type(await screen.findByLabelText('Motivo'), 'Pago vencido');
    await userEvent.click(screen.getByRole('button', { name: 'Suspender empresa' }));
    await screen.findByRole('alert');
    await userEvent.click(screen.getByRole('button', { name: 'Suspender empresa' }));
    await waitFor(function () {
      expect(api.suspenderEmpresa).toHaveBeenCalledTimes(2);
    });
    const [primera, segunda] = vi.mocked(api.suspenderEmpresa).mock.calls;
    expect(segunda).toEqual(primera);
  });

  it('si el estado cambió mientras tanto, lo recarga y borra el motivo', async function () {
    vi.mocked(api.suspenderEmpresa).mockImplementation(function () {
      vi.mocked(api.obtenerEmpresa).mockResolvedValue({
        ...NORTE,
        estadoOperativo: 'suspendida',
        versionEstado: 3,
      });
      return Promise.reject(new ErrorApi(409, ['El estado de la empresa cambió']));
    });
    renderizar('/plataforma/empresas/5');
    await userEvent.type(await screen.findByLabelText('Motivo'), 'Pago vencido');
    await userEvent.click(screen.getByRole('button', { name: 'Suspender empresa' }));
    expect(await screen.findByRole('button', { name: 'Reactivar empresa' })).toBeDisabled();
    expect(screen.getByText('El estado de la empresa cambió')).toBeVisible();
    expect(screen.getByLabelText('Motivo')).toHaveValue('');
    expect(api.reactivarEmpresa).not.toHaveBeenCalled();
  });

  it('reactiva una empresa suspendida', async function () {
    vi.mocked(api.reactivarEmpresa).mockResolvedValue({
      id: 6,
      estadoOperativo: 'activa',
      versionEstado: 2,
      repetido: false,
    });
    renderizar('/plataforma/empresas/6');
    await userEvent.type(await screen.findByLabelText('Motivo'), 'Pago recibido');
    await userEvent.click(screen.getByRole('button', { name: 'Reactivar empresa' }));
    expect(await screen.findByText('La empresa quedó activa.')).toBeVisible();
    expect(api.reactivarEmpresa).toHaveBeenCalledWith(
      6,
      expect.objectContaining({ motivo: 'Pago recibido', versionEsperada: 1 }),
    );
  });

  it('sin código ofrece asignarlo y no deja invitar', async function () {
    vi.mocked(api.asignarCodigoEmpresa).mockImplementation(function () {
      vi.mocked(api.obtenerEmpresa).mockResolvedValue({ ...SUR, codigoEmpresa: 'sur-1' });
      return Promise.resolve({ id: 6, codigoEmpresa: 'sur-1', asignado: true });
    });
    renderizar('/plataforma/empresas/6');
    const campo = await screen.findByLabelText('Código de empresa');
    expect(screen.queryByRole('heading', { name: /Invitar/ })).not.toBeInTheDocument();
    await userEvent.type(campo, 'sur-1');
    await userEvent.click(screen.getByRole('button', { name: 'Asignar código' }));
    expect(await screen.findByRole('heading', { name: /Invitar/ })).toBeVisible();
    expect(api.asignarCodigoEmpresa).toHaveBeenCalledWith(6, 'sur-1');
    expect(screen.queryByRole('button', { name: 'Asignar código' })).not.toBeInTheDocument();
  });

  it('cambia el subdominio y muestra el rechazo si está ocupado', async function () {
    vi.mocked(api.cambiarSubdominioEmpresa)
      .mockRejectedValueOnce(new ErrorApi(409, ['Ese subdominio ya lo usa otra empresa.']))
      .mockResolvedValueOnce({ id: 5, subdominio: 'norte-2', cambiado: true });
    renderizar('/plataforma/empresas/5');
    await userEvent.type(await screen.findByLabelText('Subdominio nuevo'), 'norte-2');
    const boton = screen.getByRole('button', { name: 'Cambiar subdominio' });
    await userEvent.click(boton);
    expect(await screen.findByText('Ese subdominio ya lo usa otra empresa.')).toBeVisible();
    await userEvent.click(boton);
    expect(await screen.findByText('El subdominio ahora es norte-2.')).toBeVisible();
    expect(api.cambiarSubdominioEmpresa).toHaveBeenLastCalledWith(5, 'norte-2');
  });

  it('invita al primer Administrador y muestra el mensaje de la API', async function () {
    vi.mocked(api.invitarPrimerAdministrador).mockResolvedValue({ mensaje: 'Solicitud recibida' });
    renderizar('/plataforma/empresas/5');
    const seccion = await screen.findByRole('region', { name: /Invitar al primer/ });
    await userEvent.type(within(seccion).getByLabelText('Nombre'), 'Ana');
    await userEvent.type(within(seccion).getByLabelText('Correo electrónico'), 'ana@prueba.co');
    await userEvent.click(within(seccion).getByRole('button', { name: 'Enviar invitación' }));
    expect(await screen.findByText('Solicitud recibida')).toBeVisible();
    expect(api.invitarPrimerAdministrador).toHaveBeenCalledWith(5, {
      nombre: 'Ana',
      correo: 'ana@prueba.co',
    });
  });

  it('crea una empresa y abre su gestión', async function () {
    vi.mocked(api.crearEmpresa).mockResolvedValue({ ...NORTE });
    const enrutador = renderizar('/plataforma/empresas');
    await userEvent.click(await screen.findByRole('link', { name: 'Nueva empresa' }));
    await userEvent.type(screen.getByLabelText('Nombre'), ' Bodega Norte ');
    await userEvent.type(screen.getByLabelText('Identificador'), 'norte');
    await userEvent.click(screen.getByRole('button', { name: 'Crear empresa' }));
    expect(await screen.findByRole('heading', { name: 'Bodega Norte', level: 1 })).toBeVisible();
    expect(api.crearEmpresa).toHaveBeenCalledWith({
      nombre: 'Bodega Norte',
      identificador: 'norte',
    });
    expect(enrutador.state.location.pathname).toBe('/plataforma/empresas/5');
  });
});
