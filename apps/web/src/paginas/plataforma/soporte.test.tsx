import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type {
  CorreccionVinculo,
  DetalleCasoReclamo,
  EstadoSesionOperador,
} from '@almacenity/tipos';
import { alSesionExpirada, ErrorApi } from '../../api/cliente';
import * as soporte from '../../api/soporte';
import * as webauthn from '../../componentes/mfa/webauthn';
import { rutas } from '../../rutas/enrutador';
import { PERMISO_APROBAR, PERMISO_RECHAZOS, PERMISO_REVISAR, PERMISO_VER } from './textos';

vi.mock('../../api/soporte', { spy: true });
vi.mock('../../componentes/mfa/webauthn', { spy: true });

const MOTIVO = 'Prueba de control revisada';

const CASO: DetalleCasoReclamo = {
  id: 7,
  empresa: 'Bodega de prueba',
  via: 'correo',
  motivo: 'conflicto',
  estado: 'pendiente',
  creadoEn: '2026-12-10T15:00:00.000Z',
  correoEnmascarado: 'a***@prueba.co',
  evidencia: { id: 31, tipo: 'codigo_correo_contacto', demostradaEn: '2026-12-10T15:00:00.000Z' },
  contactoVigente: true,
  perfilDeOtraCuenta: false,
  cuentaConPerfil: false,
  historialesDistintos: true,
  impedimento: null,
  revisionPorAprobar: null,
  revisiones: [],
};

const CASO_AJENO: DetalleCasoReclamo = {
  ...CASO,
  perfilDeOtraCuenta: true,
  impedimento: 'perfil_de_otra_cuenta',
};

const CORRECCION: CorreccionVinculo = {
  id: 4,
  reclamoId: 7,
  empresa: 'Bodega de prueba',
  estado: 'por_aprobar',
  motivo: MOTIVO,
  evidencia: { tipo: 'codigo_correo_contacto', demostradaEn: '2026-12-10T15:00:00.000Z' },
  requiereSegundaAprobacion: true,
  propuestaPor: 'Operadora',
  propuestaEn: '2026-12-11T15:00:00.000Z',
  propia: false,
  impedimento: null,
  aprobacion: null,
};

function paginaDe(correcciones: CorreccionVinculo[]) {
  return { correcciones, total: correcciones.length, pagina: 1, porPagina: 20 };
}

function sesionCon(permisos: string[], mfaCompletado = true): EstadoSesionOperador {
  return {
    operador: { id: 1, nombre: 'Operadora', correo: 'operadora@prueba.co' },
    mfaCompletado,
    venceEn: '2026-12-10T23:00:00.000Z',
    permisos,
  };
}

function renderizar(ruta: string) {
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

describe('Soporte central', function () {
  beforeEach(function () {
    vi.resetAllMocks();
    vi.mocked(webauthn.passkeysDisponibles).mockReturnValue(false);
    vi.mocked(soporte.obtenerSesionOperador).mockResolvedValue(
      sesionCon([PERMISO_VER, PERMISO_REVISAR, PERMISO_APROBAR]),
    );
    vi.mocked(soporte.obtenerMfaOperador).mockResolvedValue({
      mfaCompletado: true,
      totp: 'confirmado',
      codigosRecuperacionDisponibles: 10,
      passkeys: 0,
    });
    vi.mocked(soporte.obtenerCaso).mockResolvedValue(CASO);
    vi.mocked(soporte.listarCorrecciones).mockResolvedValue(paginaDe([]));
    vi.mocked(soporte.reautenticarTotpOperador).mockResolvedValue(undefined);
    vi.mocked(soporte.revisarCaso).mockResolvedValue({ id: 7, estado: 'por_aprobar' });
    vi.mocked(soporte.aprobarCaso).mockResolvedValue({ id: 7, estado: 'vinculado' });
  });

  it('sin sesión pide correo y contraseña de operador', async function () {
    vi.mocked(soporte.obtenerSesionOperador).mockRejectedValue(new ErrorApi(401, ['Sin sesión']));
    vi.mocked(soporte.iniciarSesionOperador).mockResolvedValue({});
    renderizar('/plataforma/reclamos');
    const usuario = userEvent.setup();

    await usuario.type(await screen.findByLabelText('Correo'), 'operadora@prueba.co');
    await usuario.type(screen.getByLabelText('Contraseña'), 'frase');
    await usuario.click(screen.getByRole('button', { name: 'Ingresar' }));

    expect(soporte.iniciarSesionOperador).toHaveBeenCalledWith('operadora@prueba.co', 'frase');
    expect(soporte.listarCasos).not.toHaveBeenCalled();
  });

  it('con el MFA pendiente pide el segundo factor antes de mostrar casos', async function () {
    vi.mocked(soporte.obtenerSesionOperador).mockResolvedValueOnce(sesionCon([PERMISO_VER], false));
    vi.mocked(soporte.verificarTotpOperador).mockResolvedValue({ mfaCompletado: true });
    vi.mocked(soporte.listarCasos).mockResolvedValue({
      casos: [],
      total: 0,
      pagina: 1,
      porPagina: 20,
    });
    renderizar('/plataforma');
    const usuario = userEvent.setup();

    await usuario.type(await screen.findByLabelText('Código de tu app de autenticación'), '123456');
    expect(soporte.listarCasos).not.toHaveBeenCalled();
    await usuario.click(screen.getByRole('button', { name: 'Verificar' }));

    expect(await screen.findByText('No hay casos con este filtro.')).toBeInTheDocument();
  });

  it('una cuenta sin permisos de soporte no ve secciones', async function () {
    vi.mocked(soporte.obtenerSesionOperador).mockResolvedValue(
      sesionCon(['plataforma.empresas.ver']),
    );
    renderizar('/plataforma');

    expect(
      await screen.findByText('Tu cuenta de operador no tiene funciones de soporte.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Reclamos' })).not.toBeInTheDocument();
  });

  it('registra la revisión con la prueba del caso, después de reautenticarse', async function () {
    renderizar('/plataforma/reclamos/7');
    const usuario = userEvent.setup();

    await usuario.click(await screen.findByRole('radio', { name: /Vincular el perfil/ }));
    expect(screen.getByText(/otra persona debe aprobarlo/)).toBeInTheDocument();
    await usuario.type(await screen.findByLabelText('Código de tu app de autenticación'), '123456');
    const confirmar = screen.getByRole('button', { name: 'Confirmar con el código' });
    expect(confirmar).toBeDisabled();
    await usuario.type(screen.getByLabelText('Motivo'), MOTIVO);
    await usuario.click(confirmar);

    await waitFor(function () {
      expect(soporte.revisarCaso).toHaveBeenCalledWith(7, {
        decision: 'vincular',
        motivo: MOTIVO,
        evidenciaId: 31,
      });
    });
    expect(soporte.reautenticarTotpOperador).toHaveBeenCalledWith('123456');
    expect(vi.mocked(soporte.reautenticarTotpOperador).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(soporte.revisarCaso).mock.invocationCallOrder[0],
    );
  });

  it('si el segundo factor falla no envía la decisión', async function () {
    vi.mocked(soporte.reautenticarTotpOperador).mockRejectedValue(
      new ErrorApi(400, ['El código no es válido']),
    );
    renderizar('/plataforma/reclamos/7');
    const usuario = userEvent.setup();
    await usuario.click(await screen.findByRole('radio', { name: /Cerrar sin resolver/ }));
    await usuario.type(screen.getByLabelText('Motivo'), MOTIVO);
    await usuario.type(await screen.findByLabelText('Código de tu app de autenticación'), '000000');
    await usuario.click(screen.getByRole('button', { name: 'Confirmar con el código' }));

    expect(await screen.findByText('El código no es válido')).toBeInTheDocument();
    expect(soporte.revisarCaso).not.toHaveBeenCalled();
  });

  it('sin prueba de control explica el bloqueo y solo permite cerrar sin resolver', async function () {
    vi.mocked(soporte.obtenerCaso).mockResolvedValue({
      ...CASO,
      evidencia: null,
      impedimento: 'sin_evidencia',
    });
    renderizar('/plataforma/reclamos/7');

    expect(await screen.findByText(/No hay una prueba de control/)).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Vincular el perfil/ })).toBeDisabled();
    expect(screen.getByRole('radio', { name: /Cerrar sin resolver/ })).toBeEnabled();
  });

  it('quien revisó no ve la segunda aprobación; otra persona sí', async function () {
    vi.mocked(soporte.obtenerCaso).mockResolvedValueOnce({
      ...CASO,
      estado: 'por_aprobar',
      revisionPorAprobar: { id: 12, propia: true },
    });
    renderizar('/plataforma/reclamos/7');
    expect(await screen.findByText(/la debe dar otra persona/)).toBeInTheDocument();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  });

  it('aprueba con la revisión vigente', async function () {
    vi.mocked(soporte.obtenerCaso).mockResolvedValue({
      ...CASO,
      estado: 'por_aprobar',
      revisionPorAprobar: { id: 12, propia: false },
    });
    renderizar('/plataforma/reclamos/7');
    const usuario = userEvent.setup();
    await usuario.click(await screen.findByRole('radio', { name: /Aprobar la vinculación/ }));
    await usuario.type(screen.getByLabelText('Motivo'), MOTIVO);
    await usuario.type(await screen.findByLabelText('Código de tu app de autenticación'), '123456');
    await usuario.click(screen.getByRole('button', { name: 'Confirmar con el código' }));

    await waitFor(function () {
      expect(soporte.aprobarCaso).toHaveBeenCalledWith(7, {
        revisionId: 12,
        decision: 'aprobada',
        motivo: MOTIVO,
      });
    });
  });

  it('un perfil de otra cuenta no se vincula con el reclamo: ofrece la corrección aparte', async function () {
    vi.mocked(soporte.obtenerCaso).mockResolvedValue(CASO_AJENO);
    renderizar('/plataforma/reclamos/7');

    expect(await screen.findByRole('radio', { name: /Vincular el perfil/ })).toBeDisabled();
    expect(screen.getByText(/Un reclamo no puede separarlo/)).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Proponer la corrección' })).toHaveAttribute(
      'href',
      '/plataforma/correcciones-vinculo/nueva/7',
    );
  });

  it('sin permiso para revisar, o con una corrección en curso, no ofrece proponer otra', async function () {
    vi.mocked(soporte.obtenerCaso).mockResolvedValue(CASO_AJENO);
    vi.mocked(soporte.listarCorrecciones).mockResolvedValue(paginaDe([CORRECCION]));
    renderizar('/plataforma/reclamos/7');

    expect(await screen.findByRole('link', { name: 'Corrección 4' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Proponer la corrección' })).not.toBeInTheDocument();
  });

  it('propone la corrección con la prueba del caso, después de reautenticarse', async function () {
    vi.mocked(soporte.obtenerCaso).mockResolvedValue(CASO_AJENO);
    vi.mocked(soporte.proponerCorreccion).mockResolvedValue({ id: 4, estado: 'por_aprobar' });
    vi.mocked(soporte.obtenerCorreccion).mockResolvedValue({ ...CORRECCION, propia: true });
    renderizar('/plataforma/correcciones-vinculo/nueva/7');
    const usuario = userEvent.setup();

    await usuario.click(await screen.findByRole('radio', { name: /Separar el perfil/ }));
    expect(screen.getByText(/otra persona debe aprobarlo/)).toBeInTheDocument();
    await usuario.type(screen.getByLabelText('Motivo'), MOTIVO);
    await usuario.type(await screen.findByLabelText('Código de tu app de autenticación'), '123456');
    await usuario.click(screen.getByRole('button', { name: 'Confirmar con el código' }));

    expect(await screen.findByText(/Tú propusiste esta corrección/)).toBeInTheDocument();
    expect(soporte.reautenticarTotpOperador).toHaveBeenCalledWith('123456');
    expect(soporte.proponerCorreccion).toHaveBeenCalledWith({
      reclamoId: 7,
      evidenciaId: 31,
      motivo: MOTIVO,
    });
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  });

  it('otra persona aprueba la corrección, salvo que haya un impedimento', async function () {
    vi.mocked(soporte.obtenerCorreccion).mockResolvedValue(CORRECCION);
    vi.mocked(soporte.aprobarCorreccion).mockResolvedValue({ id: 4, estado: 'separado' });
    renderizar('/plataforma/correcciones-vinculo/4');
    const usuario = userEvent.setup();
    await usuario.click(await screen.findByRole('radio', { name: /Aprobar la separación/ }));
    await usuario.type(screen.getByLabelText('Motivo'), MOTIVO);
    await usuario.type(await screen.findByLabelText('Código de tu app de autenticación'), '123456');
    vi.mocked(soporte.obtenerCorreccion).mockResolvedValue({
      ...CORRECCION,
      impedimento: 'contacto_cambiado',
    });
    await usuario.click(screen.getByRole('button', { name: 'Confirmar con el código' }));

    expect(await screen.findByText(/El contacto del perfil cambió/)).toBeInTheDocument();
    expect(soporte.aprobarCorreccion).toHaveBeenCalledWith(4, {
      decision: 'aprobada',
      motivo: MOTIVO,
    });
    expect(screen.getByRole('radio', { name: /Aprobar la separación/ })).toBeDisabled();
    expect(screen.getByRole('radio', { name: /Rechazar/ })).toBeEnabled();
  });

  it('lista las correcciones y filtra por estado', async function () {
    vi.mocked(soporte.listarCorrecciones).mockResolvedValue(paginaDe([CORRECCION]));
    renderizar('/plataforma/correcciones-vinculo');
    const usuario = userEvent.setup();
    expect(await screen.findByRole('link', { name: 'Ver la corrección 4' })).toBeInTheDocument();
    await usuario.selectOptions(screen.getByLabelText('Estado'), 'por_aprobar');

    await waitFor(function () {
      expect(soporte.listarCorrecciones).toHaveBeenLastCalledWith({
        estado: 'por_aprobar',
        reclamoId: null,
        pagina: 1,
      });
    });
  });

  it('los rechazos muestran la huella recortada que entrega la api', async function () {
    vi.mocked(soporte.obtenerSesionOperador).mockResolvedValue(sesionCon([PERMISO_RECHAZOS]));
    vi.mocked(soporte.listarRechazos).mockResolvedValue({
      rechazos: [
        {
          id: 1,
          huella: '0123456789abcdef',
          versionClave: 2,
          operacion: 'compra',
          creadoEn: '2026-12-10T15:00:00.000Z',
        },
      ],
      total: 1,
      pagina: 1,
      porPagina: 20,
    });
    renderizar('/plataforma');
    const usuario = userEvent.setup();
    await usuario.type(await screen.findByLabelText('Identificador interno de la empresa'), '4');
    await usuario.click(screen.getByRole('button', { name: 'Consultar' }));

    expect(await screen.findByText('0123456789abcdef')).toBeInTheDocument();
    expect(soporte.listarRechazos).toHaveBeenCalledWith(4, 1);
  });
});

describe('peticiones del operador', function () {
  afterEach(function () {
    vi.unstubAllGlobals();
    window.localStorage.clear();
  });

  it('no envían la sesión de empresa ni la cierran con un 401', async function () {
    vi.mocked(soporte.obtenerSesionOperador).mockRestore();
    const { obtenerSesionOperador } =
      await vi.importActual<typeof import('../../api/soporte')>('../../api/soporte');
    window.localStorage.setItem('almacenity.token', 'token-de-empresa');
    const pedir = vi
      .fn()
      .mockResolvedValue(
        new Response('{}', { status: 401, headers: { 'Content-Type': 'application/json' } }),
      );
    vi.stubGlobal('fetch', pedir);
    const expirada = vi.fn();
    const quitar = alSesionExpirada(expirada);

    await expect(obtenerSesionOperador()).rejects.toMatchObject({ estado: 401 });
    quitar();

    const [, opciones] = pedir.mock.calls[0] as [string, { headers: Headers }];
    expect(opciones.headers.get('Authorization')).toBeNull();
    expect(opciones.headers.get('X-Almacenity-Empresa')).toBeNull();
    expect(expirada).not.toHaveBeenCalled();
  });
});
