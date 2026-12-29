import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type {
  AvisoEnRevision,
  AvisoVinculo,
  ColaCorreo,
  CorreccionVinculo,
  DetalleCasoReclamo,
  DetalleCorreccionVinculo,
  EstadoSesionOperador,
  SolicitudSeparacionSoporte,
} from '@almacenity/tipos';
import { alSesionExpirada, ErrorApi } from '../../api/cliente';
import * as soporte from '../../api/soporte';
import * as webauthn from '../../componentes/mfa/webauthn';
import { crearSesion } from '../../pruebas/sesion';
import { rutas } from '../../rutas/enrutador';
import { ContextoSesion } from '../../sesion/contexto';
import {
  PERMISO_APROBAR,
  PERMISO_RECHAZOS,
  PERMISO_CERRAR,
  PERMISO_REANUDAR,
  PERMISO_REENVIAR,
  PERMISO_REVISAR,
  PERMISO_VER,
} from './textos';

vi.mock('../../api/soporte', { spy: true });
vi.mock('../../componentes/mfa/webauthn', { spy: true });

const MOTIVO = 'Prueba de control revisada';

const AVISO: AvisoVinculo = {
  id: 21,
  tipo: 'perfil_recibido',
  generacion: 1,
  estado: 'no_entregado',
  intentos: 6,
  fallo: 'envio_fallido',
  proximoIntentoEn: null,
  resueltoEn: '2026-12-11T23:00:00.000Z',
  reenvios: [],
  destinatarioVerificado: true,
  reenvioDisponibleEn: null,
  plazoProveedorEn: null,
  motivoRevision: null,
  ultimoIntento: null,
  cierre: null,
  reanudadoEn: null,
  entregaConsultable: false,
};
const EN_REVISION: Partial<AvisoVinculo> = {
  estado: 'pendiente',
  resueltoEn: null,
  motivoRevision: 'plazo_proveedor',
};
const INCIERTO: Partial<AvisoVinculo> = {
  ...EN_REVISION,
  intentos: 1,
  fallo: 'resultado_incierto',
  motivoRevision: 'resultado_incierto',
  ultimoIntento: {
    generacion: 1,
    estado: 'incierto',
    iniciadoEn: '2026-12-11T22:00:00.000Z',
    resueltoEn: null,
  },
};
const FILA_REVISION: AvisoEnRevision = {
  id: 21,
  empresa: 'Bodega de prueba',
  tipo: 'perfil_recibido',
  correccionId: null,
  reclamoId: 7,
  generacion: 1,
  intentos: 1,
  revisionDesde: '2026-12-11T23:00:00.000Z',
  motivoRevision: 'resultado_incierto',
  plazoProveedorEn: null,
  ultimoIntento: {
    generacion: 1,
    estado: 'incierto',
    iniciadoEn: '2026-12-11T22:00:00.000Z',
    resueltoEn: null,
  },
  destinatarioVerificado: true,
  reenvioDisponibleEn: null,
};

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
  perfilConPedidos: true,
  impedimento: null,
  revisionPorAprobar: null,
  revisiones: [],
  cambiosContacto: [],
  avisos: [],
  bloqueoAvisos: null,
};

const CASO_AJENO: DetalleCasoReclamo = {
  ...CASO,
  perfilDeOtraCuenta: true,
  impedimento: 'perfil_de_otra_cuenta',
};

const CORRECCION: DetalleCorreccionVinculo = {
  id: 4,
  operacion: 'revinculacion',
  reclamoId: 7,
  solicitudId: null,
  empresa: 'Bodega de prueba',
  estado: 'por_aprobar',
  motivo: MOTIVO,
  evidencia: { tipo: 'codigo_correo_contacto', demostradaEn: '2026-12-10T15:00:00.000Z' },
  confirmacion: null,
  requiereSegundaAprobacion: true,
  propuestaPor: 'Operadora',
  propuestaEn: '2026-12-11T15:00:00.000Z',
  propia: false,
  impedimento: null,
  aprobacion: null,
  avisos: [],
  bloqueoAvisos: null,
};

const SOLICITUD: SolicitudSeparacionSoporte = {
  id: 9,
  empresa: 'Bodega de prueba',
  estado: 'confirmada',
  solicitadaEn: '2026-12-11T15:00:00.000Z',
  reautenticadaEn: '2026-12-11T15:00:00.000Z',
  confirmadaEn: '2026-12-11T15:03:00.000Z',
  retiradaEn: null,
  conFactor: false,
  conPedidos: true,
  impedimento: null,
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
      <ContextoSesion value={crearSesion()}>
        <RouterProvider router={enrutador} />
      </ContextoSesion>
    </QueryClientProvider>,
  );
  return enrutador;
}

describe('Soporte central', function () {
  beforeEach(function () {
    vi.resetAllMocks();
    vi.mocked(webauthn.passkeysDisponibles).mockReturnValue(false);
    vi.mocked(soporte.listarColasCorreo).mockResolvedValue({ colas: [], avisosPorMinuto: 20 });
    vi.mocked(soporte.obtenerSesionOperador).mockResolvedValue(
      sesionCon([PERMISO_VER, PERMISO_REVISAR, PERMISO_APROBAR, PERMISO_REENVIAR, PERMISO_CERRAR]),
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

  it('una cuenta sin permisos no ve secciones', async function () {
    vi.mocked(soporte.obtenerSesionOperador).mockResolvedValue(sesionCon([]));
    renderizar('/plataforma');

    expect(
      await screen.findByText('Tu cuenta de operador no tiene funciones asignadas.'),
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

  it('un perfil de otra cuenta no se vincula con el reclamo: ofrece la revinculación aparte', async function () {
    vi.mocked(soporte.obtenerCaso).mockResolvedValue(CASO_AJENO);
    renderizar('/plataforma/reclamos/7');

    expect(await screen.findByRole('radio', { name: /Vincular el perfil/ })).toBeDisabled();
    expect(screen.getByText(/Un reclamo no puede separarlo/)).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Proponer la revinculación' })).toHaveAttribute(
      'href',
      '/plataforma/correcciones-vinculo/revincular/7',
    );
  });

  it('sin permiso para revisar, o con una corrección en curso, no ofrece proponer otra', async function () {
    vi.mocked(soporte.obtenerCaso).mockResolvedValue(CASO_AJENO);
    vi.mocked(soporte.listarCorrecciones).mockResolvedValue(paginaDe([CORRECCION]));
    renderizar('/plataforma/reclamos/7');

    expect(await screen.findByRole('link', { name: 'Corrección 4' })).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'Proponer la revinculación' }),
    ).not.toBeInTheDocument();
  });

  it('propone la revinculación con la prueba del caso, después de reautenticarse', async function () {
    vi.mocked(soporte.obtenerCaso).mockResolvedValue(CASO_AJENO);
    vi.mocked(soporte.revincularPerfil).mockResolvedValue({ id: 4, estado: 'por_aprobar' });
    vi.mocked(soporte.obtenerCorreccion).mockResolvedValue({ ...CORRECCION, propia: true });
    renderizar('/plataforma/correcciones-vinculo/revincular/7');
    const usuario = userEvent.setup();

    await usuario.click(
      await screen.findByRole('radio', { name: /Vincular el perfil a la cuenta/ }),
    );
    expect(screen.getByText(/otra persona debe aprobarlo/)).toBeInTheDocument();
    await usuario.type(screen.getByLabelText('Motivo'), MOTIVO);
    await usuario.type(await screen.findByLabelText('Código de tu app de autenticación'), '123456');
    await usuario.click(screen.getByRole('button', { name: 'Confirmar con el código' }));

    expect(await screen.findByText(/Tú propusiste esta corrección/)).toBeInTheDocument();
    expect(soporte.reautenticarTotpOperador).toHaveBeenCalledWith('123456');
    expect(soporte.revincularPerfil).toHaveBeenCalledWith({
      reclamoId: 7,
      evidenciaId: 31,
      motivo: MOTIVO,
    });
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  });

  it('otra persona aprueba la corrección, salvo que haya un impedimento', async function () {
    vi.mocked(soporte.obtenerCorreccion).mockResolvedValue(CORRECCION);
    vi.mocked(soporte.aprobarCorreccion).mockResolvedValue({ id: 4, estado: 'revinculado' });
    renderizar('/plataforma/correcciones-vinculo/4');
    const usuario = userEvent.setup();
    await usuario.click(await screen.findByRole('radio', { name: /Aprobar la revinculación/ }));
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
    expect(screen.getByRole('radio', { name: /Aprobar la revinculación/ })).toBeDisabled();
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
        operacion: '',
        pagina: 1,
      });
    });
    await usuario.selectOptions(screen.getByLabelText('Operación'), 'separacion_solicitada');
    await waitFor(function () {
      expect(soporte.listarCorrecciones).toHaveBeenLastCalledWith({
        estado: 'por_aprobar',
        operacion: 'separacion_solicitada',
        pagina: 1,
      });
    });
  });

  it('presenta las dos operaciones por separado', async function () {
    renderizar('/plataforma/correcciones-vinculo');

    expect(
      await screen.findByRole('link', { name: 'Ver las solicitudes de separación' }),
    ).toHaveAttribute('href', '/plataforma/correcciones-vinculo/solicitudes');
    expect(screen.getByRole('link', { name: 'Ver los casos pendientes' })).toHaveAttribute(
      'href',
      '/plataforma/reclamos?estado=pendiente',
    );
  });

  it('un perfil separado solo se revincula con la operación aparte', async function () {
    vi.mocked(soporte.obtenerCaso).mockResolvedValue({ ...CASO, impedimento: 'perfil_separado' });
    renderizar('/plataforma/reclamos/7');

    expect(await screen.findByRole('radio', { name: /Vincular el perfil/ })).toBeDisabled();
    expect(
      await screen.findByRole('link', { name: 'Proponer la revinculación' }),
    ).toBeInTheDocument();
  });

  it('con el contacto cambiado muestra los cambios recortados y no ofrece revincular', async function () {
    vi.mocked(soporte.obtenerCaso).mockResolvedValue({
      ...CASO_AJENO,
      impedimento: 'contacto_cambiado',
      cambiosContacto: [
        {
          id: 1,
          autor: 'personal',
          anterior: 'a***@prueba.co',
          nuevo: null,
          duranteReclamo: true,
          cambiadoEn: '2026-12-11T15:00:00.000Z',
        },
      ],
    });
    renderizar('/plataforma/reclamos/7');

    expect(await screen.findByText('De a***@prueba.co a ninguno')).toBeInTheDocument();
    expect(screen.getByText(/Personal de la empresa/)).toBeInTheDocument();
    expect(screen.getByText('Durante un reclamo')).toBeInTheDocument();
    await waitFor(function () {
      expect(soporte.listarCorrecciones).toHaveBeenCalled();
    });
    expect(
      screen.queryByRole('link', { name: 'Proponer la revinculación' }),
    ).not.toBeInTheDocument();
  });

  it('lista las solicitudes de separación y filtra por estado', async function () {
    vi.mocked(soporte.listarSolicitudesSeparacion).mockResolvedValue({
      solicitudes: [SOLICITUD],
      total: 1,
      pagina: 1,
      porPagina: 20,
    });
    renderizar('/plataforma/correcciones-vinculo/solicitudes');
    const usuario = userEvent.setup();
    expect(await screen.findByRole('link', { name: 'Ver la solicitud 9' })).toHaveAttribute(
      'href',
      '/plataforma/correcciones-vinculo/solicitudes/9',
    );
    await usuario.selectOptions(screen.getByLabelText('Estado'), 'sin_confirmar');
    await waitFor(function () {
      expect(soporte.listarSolicitudesSeparacion).toHaveBeenLastCalledWith('sin_confirmar', 1);
    });
  });

  it('separa el vínculo de una solicitud confirmada, después de reautenticarse', async function () {
    vi.mocked(soporte.obtenerSolicitudSeparacion).mockResolvedValue(SOLICITUD);
    vi.mocked(soporte.separarVinculo).mockResolvedValue({ id: 4, estado: 'por_aprobar' });
    vi.mocked(soporte.obtenerCorreccion).mockResolvedValue({
      ...CORRECCION,
      operacion: 'separacion_solicitada',
      reclamoId: null,
      solicitudId: 9,
      evidencia: null,
      confirmacion: {
        solicitadaEn: SOLICITUD.solicitadaEn,
        reautenticadaEn: SOLICITUD.reautenticadaEn,
        confirmadaEn: '2026-12-11T15:03:00.000Z',
      },
      propia: true,
    });
    renderizar('/plataforma/correcciones-vinculo/solicitudes/9');
    const usuario = userEvent.setup();

    await usuario.click(await screen.findByRole('radio', { name: /Separar el perfil/ }));
    expect(screen.getByText(/otra persona debe aprobarlo/)).toBeInTheDocument();
    await usuario.type(screen.getByLabelText('Motivo'), MOTIVO);
    await usuario.type(await screen.findByLabelText('Código de tu app de autenticación'), '123456');
    await usuario.click(screen.getByRole('button', { name: 'Confirmar con el código' }));

    expect(await screen.findByText(/Tú propusiste esta corrección/)).toBeInTheDocument();
    expect(soporte.reautenticarTotpOperador).toHaveBeenCalledWith('123456');
    expect(soporte.separarVinculo).toHaveBeenCalledWith({ solicitudId: 9, motivo: MOTIVO });
    expect(screen.getByRole('link', { name: 'Ver la solicitud 9' })).toBeInTheDocument();
    expect(screen.queryByText('Prueba de control')).not.toBeInTheDocument();
  });

  it('una solicitud retirada no se puede ejecutar', async function () {
    vi.mocked(soporte.obtenerSolicitudSeparacion).mockResolvedValue({
      ...SOLICITUD,
      estado: 'retirada',
      retiradaEn: '2026-12-11T16:00:00.000Z',
    });
    renderizar('/plataforma/correcciones-vinculo/solicitudes/9');

    expect(await screen.findByText('La retiró la misma cuenta')).toBeInTheDocument();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  });

  it('muestra el estado de los avisos de una corrección completa', async function () {
    vi.mocked(soporte.obtenerCorreccion).mockResolvedValue({
      ...CORRECCION,
      estado: 'revinculado',
      avisos: [
        {
          ...AVISO,
          tipo: 'perfil_separado',
          estado: 'no_entregado',
          intentos: 1,
          fallo: 'sin_correo_verificado',
          resueltoEn: '2026-12-11T15:05:00.000Z',
        },
        {
          ...AVISO,
          id: 22,
          tipo: 'perfil_recibido',
          estado: 'enviado',
          intentos: 1,
          fallo: null,
          resueltoEn: '2026-12-11T15:05:00.000Z',
        },
      ],
    });
    renderizar('/plataforma/correcciones-vinculo/4');

    expect(await screen.findByText('No se pudo entregar')).toBeInTheDocument();
    expect(screen.getByText(/no tiene un correo de acceso verificado/)).toBeInTheDocument();
    expect(screen.getByText('Enviado')).toBeInTheDocument();
  });

  it('muestra el aviso de un primer vínculo completado por el soporte', async function () {
    vi.mocked(soporte.obtenerCaso).mockResolvedValue({
      ...CASO,
      estado: 'vinculado',
      avisos: [
        {
          ...AVISO,
          tipo: 'perfil_recibido',
          estado: 'pendiente',
          intentos: 1,
          fallo: 'envio_fallido',
          resueltoEn: null,
        },
      ],
    });
    renderizar('/plataforma/reclamos/7');

    expect(await screen.findByText('A la cuenta que recibió el perfil')).toBeInTheDocument();
    expect(screen.getByText(/no cambia el vínculo/)).toBeInTheDocument();
    expect(screen.getByText(/El envío falló/)).toBeInTheDocument();
  });

  it('reenvía un aviso sin entregar con motivo y segundo factor, sin registrar otra decisión', async function () {
    vi.mocked(soporte.obtenerCaso).mockResolvedValue({
      ...CASO,
      estado: 'vinculado',
      avisos: [AVISO],
    });
    vi.mocked(soporte.reenviarAviso).mockResolvedValue({ id: 21, generacion: 2 });
    renderizar('/plataforma/reclamos/7');
    const usuario = userEvent.setup();
    await usuario.click(await screen.findByRole('button', { name: 'Reenviar aviso' }));
    await usuario.click(await screen.findByRole('radio', { name: /Reenviar solo el correo/ }));
    await usuario.type(screen.getByLabelText('Motivo'), MOTIVO);
    await usuario.type(await screen.findByLabelText(/Código de tu app/), '123456');
    vi.mocked(soporte.obtenerCaso).mockResolvedValue({
      ...CASO,
      estado: 'vinculado',
      avisos: [{ ...AVISO, generacion: 2, estado: 'pendiente', intentos: 0, fallo: null }],
    });
    await usuario.click(screen.getByRole('button', { name: 'Confirmar con el código' }));

    await waitFor(function () {
      expect(soporte.reenviarAviso).toHaveBeenCalledWith(21, { generacion: 1, motivo: MOTIVO });
    });
    expect(soporte.reautenticarTotpOperador).toHaveBeenCalledWith('123456');
    expect(soporte.revisarCaso).not.toHaveBeenCalled();
    expect(soporte.aprobarCaso).not.toHaveBeenCalled();
    await waitFor(function () {
      expect(screen.queryByLabelText('Motivo')).not.toBeInTheDocument();
    });
  });

  it('con permiso de revisar pero no de reenviar no ofrece reenviar', async function () {
    vi.mocked(soporte.obtenerSesionOperador).mockResolvedValue(
      sesionCon([PERMISO_VER, PERMISO_REVISAR, PERMISO_APROBAR]),
    );
    vi.mocked(soporte.obtenerCorreccion).mockResolvedValue({
      ...CORRECCION,
      estado: 'revinculado',
      avisos: [AVISO],
    });
    renderizar('/plataforma/correcciones-vinculo/4');
    expect(await screen.findByText('No se pudo entregar')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reenviar aviso' })).not.toBeInTheDocument();
  });

  it.each([
    [{ destinatarioVerificado: false }, /no tiene un correo de acceso verificado. El aviso/],
    [{ reenvioDisponibleEn: '2026-12-12T15:00:00.000Z' }, /Se puede reenviar desde/],
    [{ plazoProveedorEn: '2026-12-12T15:00:00.000Z' }, /pidió no enviar antes de/],
    [
      { ...EN_REVISION, plazoProveedorEn: '2026-12-17T15:00:00.000Z' },
      /pidió esperar más de 24 horas/,
    ],
  ])('bloquea el reenvío y explica por qué: %j', async function (condicion, texto) {
    vi.mocked(soporte.obtenerCaso).mockResolvedValue({
      ...CASO,
      estado: 'vinculado',
      avisos: [{ ...AVISO, ...condicion }],
    });
    renderizar('/plataforma/reclamos/7');
    expect(await screen.findByText(texto)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reenviar aviso' })).not.toBeInTheDocument();
  });

  it('un aviso en revisión se puede reenviar cuando pasa el plazo del proveedor', async function () {
    vi.mocked(soporte.obtenerCaso).mockResolvedValue({
      ...CASO,
      estado: 'vinculado',
      avisos: [{ ...AVISO, ...EN_REVISION }],
    });
    renderizar('/plataforma/reclamos/7');
    expect(await screen.findByText('En revisión')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reenviar aviso' })).toBeInTheDocument();
  });

  it('un resultado incierto se explica y solo se reenvía aceptando el posible duplicado', async function () {
    vi.mocked(soporte.obtenerCaso).mockResolvedValue({
      ...CASO,
      estado: 'vinculado',
      avisos: [{ ...AVISO, ...INCIERTO }],
    });
    vi.mocked(soporte.reenviarAviso).mockResolvedValue({ id: 21, generacion: 2 });
    renderizar('/plataforma/reclamos/7');
    expect(await screen.findByText(/No se sabe si el correo llegó: el/)).toBeInTheDocument();
    expect(screen.getByText(/Sin respuesta confirmada/)).toBeInTheDocument();
    const usuario = userEvent.setup();
    await usuario.click(screen.getByRole('button', { name: 'Resolver aviso' }));
    expect(screen.queryByRole('radio', { name: /confirmada por el proveedor/ })).toBeNull();
    await usuario.click(
      await screen.findByRole('radio', {
        name: /Reenviar aunque el correo pueda llegar dos veces/,
      }),
    );
    await usuario.type(screen.getByLabelText('Motivo'), MOTIVO);
    await usuario.type(await screen.findByLabelText(/Código de tu app/), '123456');
    await usuario.click(screen.getByRole('button', { name: 'Confirmar con el código' }));
    await waitFor(function () {
      expect(soporte.reenviarAviso).toHaveBeenCalledWith(21, {
        generacion: 1,
        motivo: MOTIVO,
        aceptaDuplicado: true,
      });
    });
  });

  it('un aviso incierto se puede cerrar sin reenviar, aunque no se pueda reenviar todavía', async function () {
    vi.mocked(soporte.obtenerCaso).mockResolvedValue({
      ...CASO,
      estado: 'vinculado',
      avisos: [
        {
          ...AVISO,
          ...INCIERTO,
          entregaConsultable: true,
          reenvioDisponibleEn: '2026-12-12T15:00:00.000Z',
        },
      ],
    });
    vi.mocked(soporte.cerrarAviso).mockResolvedValue({
      id: 21,
      resultado: 'entrega_no_confirmada',
    });
    renderizar('/plataforma/reclamos/7');
    const usuario = userEvent.setup();
    await usuario.click(await screen.findByRole('button', { name: 'Resolver aviso' }));
    expect(screen.queryByRole('radio', { name: /Reenviar/ })).not.toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /confirmada por el proveedor/ })).toBeInTheDocument();
    await usuario.click(screen.getByRole('radio', { name: /entrega no confirmada/ }));
    await usuario.type(screen.getByLabelText('Motivo'), MOTIVO);
    await usuario.type(await screen.findByLabelText(/Código de tu app/), '123456');
    await usuario.click(screen.getByRole('button', { name: 'Confirmar con el código' }));
    await waitFor(function () {
      expect(soporte.cerrarAviso).toHaveBeenCalledWith(21, {
        generacion: 1,
        resultado: 'entrega_no_confirmada',
        motivo: MOTIVO,
      });
    });
    expect(soporte.reenviarAviso).not.toHaveBeenCalled();
  });

  it.each([
    [PERMISO_REENVIAR, /Reenviar aunque/, /Cerrar sin reenviar/],
    [PERMISO_CERRAR, /Cerrar sin reenviar/, /Reenviar aunque/],
  ])('con solo %s un aviso incierto no ofrece la otra acción', async function (permiso, si, no) {
    vi.mocked(soporte.obtenerSesionOperador).mockResolvedValue(sesionCon([PERMISO_VER, permiso]));
    vi.mocked(soporte.obtenerCaso).mockResolvedValue({
      ...CASO,
      estado: 'vinculado',
      avisos: [{ ...AVISO, ...INCIERTO }],
    });
    renderizar('/plataforma/reclamos/7');
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Resolver aviso' }));
    expect(await screen.findByRole('radio', { name: si })).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: no })).not.toBeInTheDocument();
  });

  it('un aviso cerrado sin evidencia no dice que llegó y ya no se resuelve', async function () {
    vi.mocked(soporte.obtenerCaso).mockResolvedValue({
      ...CASO,
      estado: 'vinculado',
      avisos: [
        {
          ...AVISO,
          estado: 'cerrado',
          fallo: 'resultado_incierto',
          cierre: {
            resultado: 'entrega_no_confirmada',
            motivo: MOTIVO,
            cerradoPor: 'Operadora de turno',
            cerradoEn: '2026-12-12T15:00:00.000Z',
            evidencia: null,
            evidenciaEn: null,
          },
        },
      ],
    });
    renderizar('/plataforma/reclamos/7');
    expect(
      await screen.findByText('Cerrado sin reenvío; entrega no confirmada'),
    ).toBeInTheDocument();
    expect(screen.getByText(/Por Operadora de turno/)).toBeInTheDocument();
    expect(screen.queryByText(/entrega confirmada/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /aviso$/ })).not.toBeInTheDocument();
  });

  describe('colas detenidas por el proveedor', function () {
    const COLA: ColaCorreo = {
      id: '7d4c1c0e-0b0f-4a55-9f7e-3f6f0a1b2c3d',
      tipo: 'instancia',
      actual: true,
      plazoEn: null,
      avisos: 41,
      reanudables: 40,
      ultimaReanudacion: null,
    };

    beforeEach(function () {
      vi.mocked(soporte.listarAvisosEnRevision).mockResolvedValue({
        avisos: [],
        total: 0,
        pagina: 1,
        porPagina: 20,
      });
      vi.mocked(soporte.obtenerSesionOperador).mockResolvedValue(
        sesionCon([PERMISO_VER, PERMISO_REANUDAR]),
      );
    });

    it('reanuda la cola completa con motivo y segundo factor', async function () {
      vi.mocked(soporte.listarColasCorreo).mockResolvedValue({
        colas: [COLA],
        avisosPorMinuto: 20,
      });
      vi.mocked(soporte.reanudarCola).mockResolvedValue({ id: COLA.id, avisosAfectados: 40 });
      renderizar('/plataforma/avisos-en-revision');
      const usuario = userEvent.setup();
      expect(await screen.findByText(/hasta 20 por minuto/)).toBeInTheDocument();
      await usuario.click(screen.getByRole('button', { name: 'Reanudar cola' }));
      await usuario.click(screen.getByRole('radio', { name: /reanudar 40 avisos/ }));
      await usuario.type(screen.getAllByLabelText('Motivo').at(-1) as HTMLElement, MOTIVO);
      await usuario.type(await screen.findByLabelText(/Código de tu app/), '123456');
      await usuario.click(screen.getByRole('button', { name: 'Confirmar con el código' }));
      await waitFor(function () {
        expect(soporte.reanudarCola).toHaveBeenCalledWith(COLA.id, MOTIVO);
      });
      expect(soporte.reautenticarTotpOperador).toHaveBeenCalledWith('123456');
    });

    it.each([
      ['con el plazo vigente', { plazoEn: '2026-12-18T15:00:00.000Z' }, true],
      ['sin avisos por reanudar', { reanudables: 0 }, true],
      ['sin el permiso', {}, false],
    ])('%s no ofrece reanudar', async function (_caso, cambio, conPermiso) {
      vi.mocked(soporte.obtenerSesionOperador).mockResolvedValue(
        sesionCon([PERMISO_VER, conPermiso ? PERMISO_REANUDAR : PERMISO_REENVIAR]),
      );
      vi.mocked(soporte.listarColasCorreo).mockResolvedValue({
        colas: [{ ...COLA, ...cambio }],
        avisosPorMinuto: 20,
      });
      renderizar('/plataforma/avisos-en-revision');
      expect(await screen.findByText('Instancia del proveedor')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Reanudar cola' })).not.toBeInTheDocument();
    });
  });

  it('la lista general muestra los avisos en revisión, filtra y enlaza a su origen', async function () {
    vi.mocked(soporte.listarAvisosEnRevision).mockResolvedValue({
      avisos: [
        FILA_REVISION,
        {
          ...FILA_REVISION,
          id: 22,
          reclamoId: null,
          correccionId: 4,
          motivoRevision: 'plazo_proveedor',
          plazoProveedorEn: '2026-12-17T15:00:00.000Z',
        },
      ],
      total: 41,
      pagina: 1,
      porPagina: 20,
    });
    const enrutador = renderizar('/plataforma/avisos-en-revision');
    expect(await screen.findByRole('link', { name: 'Ver el caso del aviso 21' })).toHaveAttribute(
      'href',
      '/plataforma/reclamos/7',
    );
    expect(screen.getByRole('link', { name: 'Ver la corrección del aviso 22' })).toHaveAttribute(
      'href',
      '/plataforma/correcciones-vinculo/4',
    );
    expect(screen.queryByRole('button', { name: 'Reenviar aviso' })).not.toBeInTheDocument();
    expect(soporte.listarAvisosEnRevision).toHaveBeenCalledWith('', 1);
    await userEvent.setup().selectOptions(screen.getByLabelText('Motivo'), 'resultado_incierto');
    await waitFor(function () {
      expect(soporte.listarAvisosEnRevision).toHaveBeenCalledWith('resultado_incierto', 1);
    });
    expect(enrutador.state.location.search).toBe('?motivo=resultado_incierto');
  });

  it('la lista general vacía lo dice', async function () {
    vi.mocked(soporte.listarAvisosEnRevision).mockResolvedValue({
      avisos: [],
      total: 0,
      pagina: 1,
      porPagina: 20,
    });
    renderizar('/plataforma/avisos-en-revision');
    expect(await screen.findByText(/No hay avisos en revisión/)).toBeInTheDocument();
  });

  it.each([
    ['sin_calendario', /falta configurar las esperas/],
    ['sin_canal', /falta configurar el canal de correo/],
  ] as const)('muestra el bloqueo operativo %s', async function (bloqueoAvisos, texto) {
    vi.mocked(soporte.obtenerCaso).mockResolvedValue({
      ...CASO,
      estado: 'vinculado',
      avisos: [{ ...AVISO, estado: 'pendiente', intentos: 0, fallo: null, resueltoEn: null }],
      bloqueoAvisos,
    });
    renderizar('/plataforma/reclamos/7');
    expect(await screen.findByText(texto)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reenviar aviso' })).not.toBeInTheDocument();
  });

  it('muestra quién pidió cada reenvío, el motivo y el resultado anterior', async function () {
    vi.mocked(soporte.obtenerCaso).mockResolvedValue({
      ...CASO,
      estado: 'vinculado',
      avisos: [
        {
          ...AVISO,
          generacion: 2,
          estado: 'enviado',
          intentos: 1,
          fallo: null,
          reenvios: [
            {
              generacion: 2,
              motivo: 'El canal volvió a funcionar',
              solicitadoPor: 'Operadora de turno',
              solicitadoEn: '2026-12-12T15:00:00.000Z',
              aceptoDuplicado: true,
              anterior: {
                intentos: 6,
                fallo: 'envio_fallido',
                resueltoEn: '2026-12-11T23:00:00.000Z',
              },
            },
          ],
        },
      ],
    });
    renderizar('/plataforma/reclamos/7');
    expect(await screen.findByText(/pedido por Operadora de turno/)).toBeInTheDocument();
    expect(screen.getByText('El canal volvió a funcionar')).toBeInTheDocument();
    expect(screen.getByText(/aceptó que el correo podía llegar dos veces/)).toBeInTheDocument();
    expect(screen.getByText(/El envío 1 no se entregó. Intentos: 6/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reenviar aviso' })).not.toBeInTheDocument();
  });

  it('una solicitud sin confirmar no se puede ejecutar', async function () {
    vi.mocked(soporte.obtenerSolicitudSeparacion).mockResolvedValue({
      ...SOLICITUD,
      estado: 'sin_confirmar',
      confirmadaEn: null,
      impedimento: 'sin_confirmar',
    });
    renderizar('/plataforma/correcciones-vinculo/solicitudes/9');

    expect(await screen.findByText(/no ha confirmado la solicitud/)).toBeInTheDocument();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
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
