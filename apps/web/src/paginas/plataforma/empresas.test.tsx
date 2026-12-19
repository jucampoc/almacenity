import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type {
  EmpresaPlataforma,
  EstadoCorreoCobros,
  EstadoSesionOperador,
  PlanPlataforma,
  SuscripcionHistorial,
} from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import * as api from '../../api/empresasPlataforma';
import * as soporte from '../../api/soporte';
import { rutas } from '../../rutas/enrutador';
import {
  PERMISO_EMPRESAS_CREAR,
  PERMISO_EMPRESAS_SUBDOMINIO,
  PERMISO_EMPRESAS_SUSCRIPCION,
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
  PERMISO_EMPRESAS_SUSCRIPCION,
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
  situacionSuscripcion: 'con_suscripcion',
  suscripcion: {
    id: 8,
    planId: 3,
    plan: 'Plan ficticio',
    precioPactadoCop: 900,
    limiteUsuarios: 4,
    limiteProductosActivos: 50,
    limiteAlmacenamientoBytes: 2_500_000,
    contratadaEl: '2026-11-05',
    registradaEn: '2026-11-05T15:00:00.000Z',
    estadoComercial: 'en_gracia',
    periodoPendienteDesde: '2026-12-05',
    periodoPendienteHasta: '2027-01-04',
    graciaHasta: '2026-12-12',
    terminaEl: null,
  },
  suspendidaPorImpago: false,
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
  situacionSuscripcion: 'sin_suscripcion',
  suscripcion: null,
};

const PLAN: PlanPlataforma = {
  id: 3,
  nombre: 'Plan ficticio',
  precioMensualCop: 1000,
  limiteUsuarios: 1,
  limiteProductosActivos: 1,
  limiteAlmacenamientoBytes: 1,
};

const HISTORIAL: SuscripcionHistorial[] = [
  {
    id: 8,
    planId: 3,
    plan: 'Plan ficticio',
    precioPactadoCop: 900,
    limiteUsuarios: 4,
    limiteProductosActivos: 50,
    limiteAlmacenamientoBytes: 2_500_000,
    contratadaEl: '2026-11-05',
    registradaPor: 'Operadora',
    registradaEn: '2026-11-05T15:00:00.000Z',
    cerradaPor: null,
    cerradaEn: null,
    motivoCierre: null,
    cerradaEl: null,
    tipoCierre: null,
    terminaciones: [],
    saldos: [],
    avisos: [
      {
        id: 41,
        tipo: 'inicio_gracia',
        estado: 'pendiente',
        periodoDesde: '2026-12-05',
        creadoEn: '2026-12-06T10:00:00.000Z',
        resueltoEn: null,
      },
    ],
    cobros: [
      {
        id: 21,
        periodoDesde: '2026-11-05',
        periodoHasta: '2026-12-04',
        montoCop: 900,
        fechaPago: '2026-11-05',
        referencia: 'TR-1',
        registradoPor: 'Operadora',
        registradoEn: '2026-11-05T16:00:00.000Z',
        anuladoPor: null,
        anuladoEn: null,
        motivoAnulacion: null,
      },
      {
        id: 20,
        periodoDesde: '2026-11-05',
        periodoHasta: '2026-12-04',
        montoCop: 900,
        fechaPago: '2026-11-05',
        referencia: 'TR-0',
        registradoPor: 'Operadora',
        registradoEn: '2026-11-05T15:30:00.000Z',
        anuladoPor: 'Operadora',
        anuladoEn: '2026-11-05T15:40:00.000Z',
        motivoAnulacion: 'Referencia equivocada',
      },
    ],
  },
  {
    id: 7,
    planId: 2,
    plan: 'Plan anterior',
    precioPactadoCop: 500,
    limiteUsuarios: 4,
    limiteProductosActivos: 50,
    limiteAlmacenamientoBytes: 2_500_000,
    contratadaEl: '2026-10-05',
    registradaPor: 'Operadora',
    registradaEn: '2026-10-05T15:00:00.000Z',
    cerradaPor: 'Operadora',
    cerradaEn: '2026-11-05T15:00:00.000Z',
    motivoCierre: 'Cambió de plan',
    cerradaEl: '2026-11-04',
    tipoCierre: 'reemplazo',
    terminaciones: [],
    saldos: [
      {
        id: 51,
        sentido: 'a_favor',
        montoCop: 100,
        motivo: 'Días pagados sin usar',
        registradoPor: 'Operadora',
        registradoEn: '2026-11-05T16:00:00.000Z',
        anuladoPor: null,
        anuladoEn: null,
        motivoAnulacion: null,
        liquidadoPor: null,
        liquidadoEn: null,
        motivoLiquidacion: null,
      },
    ],
    avisos: [],
    cobros: [],
  },
];

const CORREO: EstadoCorreoCobros = {
  canalConfigurado: true,
  reintentosConfigurados: true,
  confirmadaEn: '2026-12-01T15:00:00.000Z',
  confirmadaPor: 'Operadora',
  habilitado: true,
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
    vi.mocked(api.listarPlanes).mockResolvedValue([]);
    vi.mocked(api.listarSuscripciones).mockResolvedValue([]);
    vi.mocked(api.obtenerCorreoCobros).mockResolvedValue(CORREO);
    vi.mocked(api.obtenerPeriodoPorCobrar).mockResolvedValue({
      suscripcionId: 8,
      periodoDesde: '2026-12-05',
      periodoHasta: '2027-01-04',
      cicloNuevo: false,
    });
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
      expect(api.listarEmpresas).toHaveBeenLastCalledWith('norte', '', '');
    });
    await userEvent.selectOptions(screen.getByLabelText('Estado operativo'), 'suspendida');
    await waitFor(function () {
      expect(api.listarEmpresas).toHaveBeenLastCalledWith('norte', 'suspendida', '');
    });
    await userEvent.selectOptions(screen.getByLabelText('Suscripción'), 'sin_suscripcion');
    await waitFor(function () {
      expect(api.listarEmpresas).toHaveBeenLastCalledWith('norte', 'suspendida', 'sin_suscripcion');
    });
    expect(await screen.findByText('Ninguna empresa coincide con los filtros.')).toBeVisible();
    expect(enrutador.state.location.search).toBe(
      '?busqueda=norte&estado=suspendida&suscripcion=sin_suscripcion',
    );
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
    await userEvent.selectOptions(screen.getByLabelText('Estado operativo'), 'activa');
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

  it('muestra por separado el estado operativo y la suscripción', async function () {
    renderizar('/plataforma/empresas');
    const tarjetas = await screen.findAllByRole('listitem');
    expect(within(tarjetas[0]).getByText('Suspendida')).toBeVisible();
    expect(within(tarjetas[0]).getByText('Sin suscripción')).toBeVisible();
    expect(within(tarjetas[1]).getByText('Activa')).toBeVisible();
    expect(within(tarjetas[1]).getByText('Plan ficticio')).toBeVisible();
  });

  it('registra la suscripción y deja de ofrecerla', async function () {
    vi.mocked(api.listarPlanes).mockResolvedValue([
      {
        id: 3,
        nombre: 'Plan ficticio',
        precioMensualCop: 1000,
        limiteUsuarios: 1,
        limiteProductosActivos: 1,
        limiteAlmacenamientoBytes: 1,
      },
    ]);
    vi.mocked(api.registrarSuscripcion).mockImplementation(function () {
      vi.mocked(api.obtenerEmpresa).mockResolvedValue({
        ...SUR,
        situacionSuscripcion: NORTE.situacionSuscripcion,
        suscripcion: NORTE.suscripcion,
      });
      return Promise.resolve({ id: 6, planId: 3, registrada: true });
    });
    renderizar('/plataforma/empresas/6');
    const boton = await screen.findByRole('button', { name: 'Registrar suscripción' });
    expect(boton).toBeDisabled();
    await userEvent.selectOptions(screen.getByLabelText('Plan'), '3');
    fireEvent.change(screen.getByLabelText('Fecha de contratación'), {
      target: { value: '2026-12-01' },
    });
    await userEvent.click(boton);
    expect(await screen.findByText('Con suscripción')).toBeVisible();
    expect(api.registrarSuscripcion).toHaveBeenCalledWith(6, {
      planId: 3,
      contratadaEl: '2026-12-01',
      precioEsperado: 1000,
    });
    expect(screen.queryByRole('button', { name: 'Registrar suscripción' })).not.toBeInTheDocument();
  });

  it('sin planes definidos no deja registrar la suscripción', async function () {
    renderizar('/plataforma/empresas/6');
    expect(await screen.findByText(/Todavía no hay planes definidos/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Registrar suscripción' })).not.toBeInTheDocument();
  });

  it('no ofrece suscripciones ni cobros sin su permiso ni a la interna', async function () {
    renderizar(
      '/plataforma/empresas/5',
      TODOS.filter(function (permiso) {
        return permiso !== PERMISO_EMPRESAS_SUSCRIPCION;
      }),
    );
    await screen.findByRole('heading', { name: 'Bodega Norte', level: 1 });
    vi.mocked(api.obtenerEmpresa).mockResolvedValue({
      ...NORTE,
      nombre: 'Interna',
      interna: true,
      situacionSuscripcion: 'no_facturable',
      suscripcion: null,
    });
    renderizar('/plataforma/empresas/1');
    await screen.findByText('No facturable');
    expect(
      screen.queryByRole('heading', { name: /la suscripción$|cobro/ }),
    ).not.toBeInTheDocument();
    expect(api.listarPlanes).not.toHaveBeenCalled();
    expect(api.listarSuscripciones).not.toHaveBeenCalled();
  });

  it('muestra el precio pactado, el estado comercial, el próximo pago y la gracia', async function () {
    renderizar('/plataforma/empresas/5', [PERMISO_EMPRESAS_VER]);
    const datos = await screen.findByRole('region', { name: 'Datos de la empresa' });
    expect(datos).toHaveTextContent(/Precio pactado.*900 al mes/);
    expect(datos).toHaveTextContent(/Estado comercialEn gracia/);
    expect(datos).toHaveTextContent(/a más tardar5\/12\/2026/);
    expect(datos).toHaveTextContent(/Fin de la gracia12\/12\/2026/);
    expect(screen.getByText('Suscripción: en gracia')).toBeVisible();
  });

  it('reemplaza la suscripción con motivo y sin perder la anterior', async function () {
    vi.mocked(api.listarPlanes).mockResolvedValue([PLAN]);
    vi.mocked(api.reemplazarSuscripcion).mockResolvedValue({ id: 9, planId: 3 });
    renderizar('/plataforma/empresas/5');
    const boton = await screen.findByRole('button', { name: 'Reemplazar suscripción' });
    await userEvent.selectOptions(screen.getByLabelText('Plan'), '3');
    expect(screen.getByText(/Los pagos y las deudas no pasan a la nueva/)).toBeVisible();
    fireEvent.change(screen.getByLabelText('Fecha efectiva del cambio'), {
      target: { value: '2026-12-06' },
    });
    expect(boton).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Motivo del cambio'), ' Cambió de plan ');
    await userEvent.click(boton);
    await waitFor(function () {
      expect(api.reemplazarSuscripcion).toHaveBeenCalledWith(5, {
        suscripcionId: 8,
        planId: 3,
        contratadaEl: '2026-12-06',
        precioEsperado: 1000,
        motivo: 'Cambió de plan',
      });
    });
    expect(api.registrarSuscripcion).not.toHaveBeenCalled();
  });

  it('registra el cobro del periodo pendiente por el precio pactado y reactiva', async function () {
    vi.mocked(api.obtenerEmpresa).mockResolvedValue({
      ...NORTE,
      estadoOperativo: 'suspendida',
      suspendidaPorImpago: true,
    });
    vi.mocked(api.registrarCobro).mockImplementation(function () {
      vi.mocked(api.obtenerEmpresa).mockResolvedValue({
        ...NORTE,
        suscripcion: {
          ...NORTE.suscripcion!,
          estadoComercial: 'al_dia',
          periodoPendienteDesde: '2027-01-05',
          periodoPendienteHasta: '2027-02-04',
          graciaHasta: '2027-01-12',
        },
      });
      return Promise.resolve({ id: 30, repetido: false, empresaReactivada: true });
    });
    renderizar('/plataforma/empresas/5');
    expect(await screen.findByText(/Se suspendió automáticamente por impago/)).toBeVisible();
    const boton = await screen.findByRole('button', { name: 'Registrar cobro' });
    expect(boton).toBeDisabled();
    expect(screen.queryByLabelText('Monto')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Fecha del pago'), { target: { value: '2026-12-07' } });
    await userEvent.type(screen.getByLabelText('Referencia'), ' TR-2 ');
    expect(await screen.findByText(/5\/12\/2026 – 4\/01\/2027/)).toBeVisible();
    expect(api.obtenerPeriodoPorCobrar).toHaveBeenLastCalledWith(5, '2026-12-07');
    await userEvent.click(boton);
    expect(
      await screen.findByText('El cobro quedó registrado y la empresa se reactivó.'),
    ).toBeVisible();
    expect(api.registrarCobro).toHaveBeenCalledWith(5, {
      suscripcionId: 8,
      periodoDesde: '2026-12-05',
      montoCop: 900,
      fechaPago: '2026-12-07',
      referencia: 'TR-2',
      claveIdempotencia: expect.stringMatching(/^[0-9a-f-]{36}$/) as string,
    });
    await waitFor(function () {
      expect(screen.getByLabelText('Referencia')).toHaveValue('');
    });
    expect(screen.queryByText(/Se suspendió automáticamente/)).not.toBeInTheDocument();
  });

  it('reintentar un cobro tras un fallo de red conserva su clave', async function () {
    vi.mocked(api.registrarCobro).mockRejectedValue(new TypeError('sin red'));
    renderizar('/plataforma/empresas/5');
    await userEvent.type(await screen.findByLabelText('Referencia'), 'TR-2');
    await userEvent.click(screen.getByRole('button', { name: 'Registrar cobro' }));
    await screen.findByRole('alert');
    await userEvent.click(screen.getByRole('button', { name: 'Registrar cobro' }));
    await waitFor(function () {
      expect(api.registrarCobro).toHaveBeenCalledTimes(2);
    });
    const [primera, segunda] = vi.mocked(api.registrarCobro).mock.calls;
    expect(segunda).toEqual(primera);
  });

  it('muestra el historial y anula un cobro vigente con motivo', async function () {
    vi.mocked(api.listarSuscripciones).mockResolvedValue(HISTORIAL);
    vi.mocked(api.anularCobro).mockResolvedValue({
      id: 21,
      anulado: true,
      empresaSuspendida: true,
    });
    renderizar('/plataforma/empresas/5');
    const historial = await screen.findByRole('region', { name: 'Suscripciones y cobros' });
    expect(await within(historial).findByText('Cambió de plan')).toBeVisible();
    expect(within(historial).getByText('Referencia equivocada')).toBeVisible();
    const anular = within(historial).getAllByRole('button', { name: /^Anular el cobro/ });
    expect(anular).toHaveLength(1);
    await userEvent.click(anular[0]);
    expect(within(historial).getByText(/la empresa se suspende de inmediato/)).toBeVisible();
    const confirmar = within(historial).getByRole('button', { name: 'Confirmar anulación' });
    expect(confirmar).toBeDisabled();
    await userEvent.type(
      within(historial).getByLabelText('Motivo de la anulación'),
      ' Monto equivocado ',
    );
    await userEvent.click(confirmar);
    await waitFor(function () {
      expect(api.anularCobro).toHaveBeenCalledWith(5, 21, { motivo: 'Monto equivocado' });
    });
  });

  it('con el servicio suspendido cobra el periodo nuevo que indica la API', async function () {
    vi.mocked(api.obtenerPeriodoPorCobrar).mockResolvedValue({
      suscripcionId: 8,
      periodoDesde: '2026-12-18',
      periodoHasta: '2027-01-17',
      cicloNuevo: true,
    });
    vi.mocked(api.registrarCobro).mockResolvedValue({
      id: 30,
      repetido: false,
      empresaReactivada: true,
    });
    renderizar('/plataforma/empresas/5');
    expect(await screen.findByText(/empieza un periodo nuevo y no se cobra lo/)).toBeVisible();
    await userEvent.type(screen.getByLabelText('Referencia'), 'TR-3');
    await userEvent.click(screen.getByRole('button', { name: 'Registrar cobro' }));
    await waitFor(function () {
      expect(api.registrarCobro).toHaveBeenCalledWith(
        5,
        expect.objectContaining({ periodoDesde: '2026-12-18' }),
      );
    });
  });

  it('sin el periodo de la API no deja registrar el cobro', async function () {
    vi.mocked(api.obtenerPeriodoPorCobrar).mockRejectedValue(
      new ErrorApi(503, ['No disponible ahora']),
    );
    renderizar('/plataforma/empresas/5');
    await userEvent.type(await screen.findByLabelText('Referencia'), 'TR-3');
    expect(await screen.findByText('No disponible ahora')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Registrar cobro' })).toBeDisabled();
  });

  it('termina la suscripción con motivo, sin pedir una fecha', async function () {
    vi.mocked(api.terminarSuscripcion).mockImplementation(function () {
      vi.mocked(api.obtenerEmpresa).mockResolvedValue({
        ...NORTE,
        situacionSuscripcion: 'sin_suscripcion',
        suscripcion: null,
      });
      return Promise.resolve({ id: 5, suscripcionId: 8, cierraEl: '2026-12-05', cerrada: true });
    });
    renderizar('/plataforma/empresas/5');
    const boton = await screen.findByRole('button', { name: 'Terminar suscripción' });
    expect(boton).toBeDisabled();
    expect(screen.queryByLabelText(/Fecha efectiva de la terminación/)).not.toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Motivo de la terminación'), ' Se retira ');
    await userEvent.click(boton);
    expect(await screen.findByText('Sin suscripción')).toBeVisible();
    expect(api.terminarSuscripcion).toHaveBeenCalledWith(5, {
      suscripcionId: 8,
      motivo: 'Se retira',
    });
    expect(screen.queryByRole('button', { name: 'Terminar suscripción' })).not.toBeInTheDocument();
  });

  it('con una terminación pedida muestra cuándo cierra y permite anularla con motivo', async function () {
    vi.mocked(api.obtenerEmpresa).mockResolvedValue({
      ...NORTE,
      suscripcion: { ...NORTE.suscripcion!, terminaEl: '2027-01-05' },
    });
    vi.mocked(api.listarSuscripciones).mockResolvedValue([
      {
        ...HISTORIAL[0],
        terminaciones: [
          {
            id: 61,
            motivo: 'Se retira',
            solicitadaPor: 'Operadora',
            solicitadaEn: '2026-12-10T10:00:00.000Z',
            anuladaPor: null,
            anuladaEn: null,
            motivoAnulacion: null,
          },
        ],
      },
    ]);
    vi.mocked(api.anularTerminacion).mockResolvedValue({ id: 5, suscripcionId: 8 });
    renderizar('/plataforma/empresas/5');
    const terminacion = await screen.findByRole('region', { name: 'Terminar la suscripción' });
    expect(terminacion).toHaveTextContent('la suscripción cierra el 5/01/2027');
    expect(screen.queryByRole('button', { name: 'Terminar suscripción' })).not.toBeInTheDocument();
    expect(await screen.findByText(/: Se retira$/)).toBeVisible();
    await userEvent.click(
      screen.getByRole('button', { name: 'Anular la terminación de la suscripción' }),
    );
    await userEvent.type(screen.getByLabelText('Motivo de la anulación'), ' Se queda ');
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar anulación' }));
    await waitFor(function () {
      expect(api.anularTerminacion).toHaveBeenCalledWith(5, {
        suscripcionId: 8,
        motivo: 'Se queda',
      });
    });
  });

  it('convierte una suspensión por impago en manual con motivo, versión y clave', async function () {
    vi.mocked(api.obtenerEmpresa).mockResolvedValue({
      ...NORTE,
      estadoOperativo: 'suspendida',
      suspendidaPorImpago: true,
    });
    vi.mocked(api.convertirSuspensionManual).mockRejectedValueOnce(new Error('sin red'));
    renderizar('/plataforma/empresas/5');
    await userEvent.click(
      await screen.findByRole('button', { name: 'Convertir la suspensión por impago en manual' }),
    );
    const confirmar = screen.getByRole('button', { name: 'Confirmar suspensión manual' });
    expect(confirmar).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Motivo de la suspensión manual'), ' Contrato ');
    await userEvent.click(confirmar);
    await waitFor(function () {
      expect(confirmar).toBeEnabled();
    });
    vi.mocked(api.convertirSuspensionManual).mockResolvedValue({
      id: 5,
      estadoOperativo: 'suspendida',
      versionEstado: 3,
      repetido: false,
    });
    await userEvent.click(confirmar);
    await waitFor(function () {
      expect(api.convertirSuspensionManual).toHaveBeenCalledTimes(2);
    });
    const [primera, segunda] = vi.mocked(api.convertirSuspensionManual).mock.calls;
    expect(primera).toEqual([
      5,
      {
        motivo: 'Contrato',
        versionEsperada: 2,
        claveIdempotencia: expect.stringMatching(/^[0-9a-f-]{36}$/) as string,
      },
    ]);
    expect(segunda).toEqual(primera);
  });

  it('sin probar el correo no ofrece contratar ni cobrar, y al confirmarlo sí', async function () {
    vi.mocked(api.listarPlanes).mockResolvedValue([PLAN]);
    vi.mocked(api.obtenerCorreoCobros).mockResolvedValue({
      ...CORREO,
      confirmadaEn: null,
      confirmadaPor: null,
      habilitado: false,
    });
    vi.mocked(api.pedirPruebaCorreo).mockResolvedValue({ venceEn: '2026-12-10T15:10:00.000Z' });
    vi.mocked(api.confirmarPruebaCorreo).mockResolvedValue(CORREO);
    renderizar('/plataforma/empresas/5');
    await userEvent.click(
      await screen.findByRole('button', { name: 'Enviar una prueba a mi correo' }),
    );
    expect(await screen.findByText(/Enviamos un código a tu correo/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Registrar cobro' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reemplazar suscripción' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Terminar suscripción' })).toBeVisible();
    await userEvent.type(screen.getByLabelText('Código que recibiste'), 'A1B2C3D4E5F6');
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar que llegó' }));
    expect(await screen.findByRole('button', { name: 'Registrar cobro' })).toBeVisible();
    expect(vi.mocked(api.confirmarPruebaCorreo).mock.calls[0][0]).toBe('A1B2C3D4E5F6');
  });

  it('sin proveedor de correo explica qué falta y no deja pedir la prueba', async function () {
    vi.mocked(api.obtenerCorreoCobros).mockResolvedValue({
      canalConfigurado: false,
      reintentosConfigurados: false,
      confirmadaEn: null,
      confirmadaPor: null,
      habilitado: false,
    });
    renderizar('/plataforma/empresas/5');
    expect(await screen.findByText('Falta configurar el proveedor de correo.')).toBeVisible();
    expect(screen.getByText(/Falta configurar las esperas/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Enviar una prueba a mi correo' })).toBeNull();
  });

  it('muestra los límites contratados, el cierre y los avisos', async function () {
    vi.mocked(api.listarSuscripciones).mockResolvedValue(HISTORIAL);
    renderizar('/plataforma/empresas/5');
    const datos = await screen.findByRole('region', { name: 'Datos de la empresa' });
    expect(datos).toHaveTextContent(
      /4 usuarios del personal, 50 productos activos y 2,5 MB de fotos/,
    );
    const historial = await screen.findByRole('region', { name: 'Suscripciones y cobros' });
    expect(await within(historial).findByText(/4\/11\/2026, por reemplazo/)).toBeVisible();
    expect(
      within(historial).getByText(/Inicio de la gracia, periodo del 5\/12\/2026: pendiente/),
    ).toBeVisible();
  });

  it('registra y anula saldos solo en una suscripción cerrada', async function () {
    vi.mocked(api.listarSuscripciones).mockResolvedValue(HISTORIAL);
    vi.mocked(api.registrarSaldo).mockResolvedValue({ id: 52, repetido: false });
    vi.mocked(api.anularSaldo).mockResolvedValue({ id: 51, anulado: true });
    vi.mocked(api.liquidarSaldo).mockResolvedValue({ id: 51, liquidado: true });
    renderizar('/plataforma/empresas/5');
    await userEvent.click(await screen.findByRole('button', { name: 'Registrar un saldo' }));
    const guardar = screen.getByRole('button', { name: 'Guardar saldo' });
    await userEvent.selectOptions(screen.getByLabelText('Saldo'), 'a_cargo');
    await userEvent.type(screen.getByLabelText('Motivo del saldo'), ' Quedó debiendo ');
    await userEvent.type(screen.getByLabelText('Monto del saldo'), '0');
    expect(guardar).toBeDisabled();
    await userEvent.clear(screen.getByLabelText('Monto del saldo'));
    await userEvent.type(screen.getByLabelText('Monto del saldo'), '1.500');
    await userEvent.click(guardar);
    await waitFor(function () {
      expect(api.registrarSaldo).toHaveBeenCalledWith(5, 7, {
        sentido: 'a_cargo',
        montoCop: 1500,
        motivo: 'Quedó debiendo',
        claveIdempotencia: expect.stringMatching(/^[0-9a-f-]{36}$/) as string,
      });
    });
    await userEvent.click(screen.getByRole('button', { name: /^Liquidar el saldo/ }));
    await userEvent.type(screen.getByLabelText('Motivo de la liquidación'), ' Devuelto ');
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar liquidación' }));
    await waitFor(function () {
      expect(api.liquidarSaldo).toHaveBeenCalledWith(5, 51, { motivo: 'Devuelto' });
    });
    await userEvent.click(screen.getByRole('button', { name: /^Anular el saldo/ }));
    await userEvent.type(screen.getByLabelText('Motivo de la anulación'), 'Error');
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar anulación' }));
    await waitFor(function () {
      expect(api.anularSaldo).toHaveBeenCalledWith(5, 51, { motivo: 'Error' });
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
