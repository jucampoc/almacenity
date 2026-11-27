import type {
  DetalleExcepcionPago,
  DetalleFacturaInterna,
  PagoDeFactura,
  SolicitudAccionExcepcionPago,
} from '@almacenity/tipos';
import { PERMISOS_ROL_PREDETERMINADO } from '@almacenity/tipos';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ErrorApi } from '../../api/cliente';
import { ejecutarAccionExcepcionPago, obtenerExcepcionPago } from '../../api/finanzas';
import { obtenerFactura } from '../../api/ventas';
import { renderizarComo } from '../../pruebas/catalogo';
import { valorCampoFechaHora } from './fechaHecho';
import type { UsuarioDePrueba } from '../../pruebas/sesion';

vi.mock('../../api/finanzas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/finanzas')>();
  return {
    ...original,
    obtenerCobroFactura: vi.fn().mockReturnValue(new Promise(function () {})),
    obtenerExcepcionPago: vi.fn(),
    ejecutarAccionExcepcionPago: vi.fn(),
  };
});

vi.mock('../../api/ventas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/ventas')>();
  return { ...original, obtenerFactura: vi.fn() };
});

const facturaSimulada = vi.mocked(obtenerFactura);
const excepcionSimulada = vi.mocked(obtenerExcepcionPago);
const accionSimulada = vi.mocked(ejecutarAccionExcepcionPago);
const ENCARGADA = { id: 2, nombre: 'Encargada', rolPredeterminado: 'encargada' as const };
const ENCARGADA_SIN_PERMISO: UsuarioDePrueba = {
  ...ENCARGADA,
  permisos: PERMISOS_ROL_PREDETERMINADO.encargada.filter(function (permiso) {
    return permiso !== 'pagos.resolver_anulados';
  }),
};
const REPARTIDOR = { id: 7, nombre: 'Carlos Repartidor' };
const DUENO = { id: 1, nombre: 'Dueño' };
const ABIERTA_EN = '2026-01-10T15:00:00.000Z';
const PATRON_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function pagoDeFactura(
  id: number,
  medio: 'efectivo' | 'transferencia',
  monto: number,
  excepcion: PagoDeFactura['excepcion'],
): PagoDeFactura {
  return {
    id,
    monto,
    medio,
    fecha: '2026-01-05T15:00:00.000Z',
    recibidoPor: REPARTIDOR,
    estado: 'pendiente',
    excepcion,
  };
}

function facturaAnulada(numero: number, pago: PagoDeFactura): DetalleFacturaInterna {
  return {
    numero,
    fecha: '2026-01-02T15:00:00.000Z',
    formaPago: 'contado',
    plazoDias: null,
    fechaVencimiento: null,
    total: pago.monto,
    saldo: pago.monto,
    estado: 'anulada',
    cliente: { id: 4, nombre: 'Tienda La Esquina' },
    pedido: { numero: numero + 100, estado: 'cancelado' },
    planCuotas: null,
    lineas: [],
    pagos: [pago],
  };
}

const TRANSFERENCIA = facturaAnulada(
  82,
  pagoDeFactura(73, 'transferencia', 15000, {
    id: 5,
    estado: 'abierta',
    custodia: 'sin_verificar',
    resultado: null,
  }),
);

const EFECTIVO = facturaAnulada(
  83,
  pagoDeFactura(74, 'efectivo', 12000, {
    id: 6,
    estado: 'abierta',
    custodia: 'persona',
    resultado: null,
  }),
);

function detalleExcepcion(
  factura: DetalleFacturaInterna,
  cambios: Partial<DetalleExcepcionPago> = {},
): DetalleExcepcionPago {
  const pago = factura.pagos[0];
  const resumen = pago.excepcion as NonNullable<PagoDeFactura['excepcion']>;
  const custodio = resumen.custodia === 'persona' ? REPARTIDOR : null;
  return {
    ...resumen,
    version: 1,
    custodio,
    abiertaEn: ABIERTA_EN,
    abiertaPor: DUENO,
    cargaInicial: false,
    cerradaEn: null,
    cerradaPor: null,
    pago: {
      id: pago.id,
      monto: pago.monto,
      medio: pago.medio,
      fecha: pago.fecha,
      recibidoPor: pago.recibidoPor,
      estado: pago.estado,
    },
    factura: { numero: factura.numero },
    pedido: { numero: factura.pedido.numero },
    cliente: { nombre: factura.cliente.nombre },
    accionesDisponibles:
      resumen.custodia === 'persona'
        ? ['registrado_por_error', 'entregar_a_bodega', 'devolver_al_cliente']
        : ['verificar_recepcion', 'marcar_no_recibida'],
    eventos: [
      {
        id: 40 + pago.id,
        tipo: 'abierta',
        registradoPor: DUENO,
        entregadoPor: null,
        recibidoPor: null,
        custodiaResultante: resumen.custodia,
        custodioResultante: custodio,
        nota: null,
        referencia: null,
        fechaHecho: ABIERTA_EN,
        registradoEn: ABIERTA_EN,
      },
    ],
    reembolso: null,
    ...cambios,
  };
}

function seccion() {
  return screen.getByRole('region', { name: 'Pagos de la factura anulada' });
}

function formulario(id: number) {
  return screen.getByRole('form', { name: `Resolver la excepción #${id}` });
}

function hace(minutos: number) {
  return valorCampoFechaHora(new Date(Date.now() - minutos * 60_000));
}

async function abrirFormulario(usuario: ReturnType<typeof userEvent.setup>, id: number) {
  await usuario.click(await screen.findByRole('button', { name: `Resolver la excepción #${id}` }));
  return formulario(id);
}

async function completarComunes(
  usuario: ReturnType<typeof userEvent.setup>,
  form: HTMLElement,
  nota: string,
  fecha = hace(30),
) {
  await usuario.type(within(form).getByLabelText('Nota'), nota);
  fireEvent.change(within(form).getByLabelText('Fecha y hora del hecho'), {
    target: { value: fecha },
  });
}

function ultimaSolicitud(): SolicitudAccionExcepcionPago {
  return accionSimulada.mock.calls[accionSimulada.mock.calls.length - 1][1];
}

describe('PaginaFactura: excepciones de pago de una factura anulada', function () {
  beforeEach(function () {
    facturaSimulada.mockReset();
    excepcionSimulada.mockReset();
    accionSimulada.mockReset();
  });

  afterEach(function () {
    vi.restoreAllMocks();
  });

  it('una transferencia sin verificar muestra su estado, su historial y solo las acciones que envía la API', async function () {
    facturaSimulada.mockResolvedValue(TRANSFERENCIA);
    excepcionSimulada.mockResolvedValue(detalleExcepcion(TRANSFERENCIA));
    const usuario = userEvent.setup();
    renderizarComo(ENCARGADA, '/facturas/82');

    const pago = await within(
      await screen.findByRole('list', { name: 'Pagos con excepción' }),
    ).findByRole('listitem', { name: /^Pago #73 de/ });
    expect(pago).toHaveTextContent('Transferencia');
    expect(pago).toHaveTextContent('Abierta');
    expect(
      await within(pago).findByRole('list', { name: 'Historial de la excepción #5' }),
    ).toHaveTextContent('Abierta');
    expect(within(pago).getAllByText('Sin verificar').length).toBeGreaterThan(0);
    expect(excepcionSimulada).toHaveBeenCalledWith(5);

    const form = await abrirFormulario(usuario, 5);

    const opciones = within(
      within(form).getByRole('group', { name: '¿Qué pasó con el dinero?' }),
    ).getAllByRole('radio');
    expect(
      opciones.map(function (opcion) {
        return opcion.getAttribute('value');
      }),
    ).toEqual(['verificar_recepcion', 'marcar_no_recibida']);
    expect(
      opciones.every(function (opcion) {
        return !(opcion as HTMLInputElement).checked;
      }),
    ).toBe(true);
    expect(accionSimulada).not.toHaveBeenCalled();
  });

  it('el efectivo con una persona muestra quién lo tiene y las tres acciones de la API, sin elegir ninguna', async function () {
    facturaSimulada.mockResolvedValue(EFECTIVO);
    excepcionSimulada.mockResolvedValue(detalleExcepcion(EFECTIVO));
    const usuario = userEvent.setup();
    renderizarComo(ENCARGADA, '/facturas/83');

    const form = await abrirFormulario(usuario, 6);

    expect(seccion()).toHaveTextContent('Con Carlos Repartidor');
    expect(
      within(form)
        .getAllByRole('radio')
        .map(function (opcion) {
          return opcion.getAttribute('value');
        }),
    ).toEqual(['registrado_por_error', 'entregar_a_bodega', 'devolver_al_cliente']);
    expect(within(form).queryByRole('radio', { checked: true })).toBeNull();
  });

  it('sin pagos.resolver_anulados muestra el resumen en solo lectura sin consultar ni ofrecer acciones', async function () {
    facturaSimulada.mockResolvedValue(TRANSFERENCIA);
    renderizarComo(ENCARGADA_SIN_PERMISO, '/facturas/82');

    await screen.findByRole('region', { name: 'Pagos de la factura anulada' });

    expect(seccion()).toHaveTextContent('Sin verificar');
    expect(seccion()).toHaveTextContent('Abierta');
    expect(screen.queryByRole('button', { name: /Resolver la excepción/ })).toBeNull();
    expect(excepcionSimulada).not.toHaveBeenCalled();
  });

  it('una factura vigente no muestra la sección', async function () {
    facturaSimulada.mockResolvedValue({ ...TRANSFERENCIA, estado: 'pendiente' });
    renderizarComo(ENCARGADA, '/facturas/82');

    await screen.findByRole('heading', { name: 'Factura #82' });

    expect(screen.queryByRole('region', { name: 'Pagos de la factura anulada' })).toBeNull();
    expect(excepcionSimulada).not.toHaveBeenCalled();
  });

  it('exige acción, nota y fecha válida, y no envía nada sin ellas', async function () {
    facturaSimulada.mockResolvedValue(TRANSFERENCIA);
    excepcionSimulada.mockResolvedValue(detalleExcepcion(TRANSFERENCIA));
    const usuario = userEvent.setup();
    renderizarComo(ENCARGADA, '/facturas/82');
    const form = await abrirFormulario(usuario, 5);

    await usuario.click(within(form).getByRole('button', { name: 'Continuar' }));

    expect(within(form).getByText('Elige qué pasó con el dinero')).toBeInTheDocument();
    expect(within(form).getByText('Escribe una nota que explique lo ocurrido')).toBeInTheDocument();
    expect(within(form).getByText('Indica la fecha y hora del hecho')).toBeInTheDocument();

    await usuario.click(within(form).getByRole('radio', { name: /Marcar como no recibida/ }));
    await completarComunes(
      usuario,
      form,
      'No llegó',
      valorCampoFechaHora(new Date(Date.now() + 3_600_000)),
    );
    await usuario.click(within(form).getByRole('button', { name: 'Continuar' }));
    expect(within(form).getByText('La fecha del hecho no puede ser futura')).toBeInTheDocument();

    fireEvent.change(within(form).getByLabelText('Fecha y hora del hecho'), {
      target: { value: '2026-01-09T08:00' },
    });
    await usuario.click(within(form).getByRole('button', { name: 'Continuar' }));
    expect(
      within(form).getByText('La fecha del hecho no puede ser anterior a la anulación'),
    ).toBeInTheDocument();
    expect(accionSimulada).not.toHaveBeenCalled();
  });

  it('verificar la recepción exige indicar dónde está el dinero antes de confirmar', async function () {
    facturaSimulada.mockResolvedValue(TRANSFERENCIA);
    excepcionSimulada.mockResolvedValue(detalleExcepcion(TRANSFERENCIA));
    const usuario = userEvent.setup();
    renderizarComo(ENCARGADA, '/facturas/82');
    const form = await abrirFormulario(usuario, 5);

    await usuario.click(within(form).getByRole('radio', { name: /Verificar que el dinero/ }));
    await completarComunes(usuario, form, 'Llegó al banco');
    await usuario.click(within(form).getByRole('button', { name: 'Continuar' }));

    expect(within(form).getByText('Indica dónde está el dinero')).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('marcar como no recibida pide confirmación, envía la solicitud y vuelve a consultar la excepción y la factura', async function () {
    const cerrada = detalleExcepcion(TRANSFERENCIA, {
      estado: 'cerrada',
      resultado: 'no_recibida',
      version: 2,
      accionesDisponibles: [],
    });
    facturaSimulada.mockResolvedValueOnce(TRANSFERENCIA).mockResolvedValue({
      ...TRANSFERENCIA,
      pagos: [
        {
          ...TRANSFERENCIA.pagos[0],
          excepcion: {
            id: 5,
            estado: 'cerrada',
            custodia: 'sin_verificar',
            resultado: 'no_recibida',
          },
        },
      ],
    });
    excepcionSimulada
      .mockResolvedValueOnce(detalleExcepcion(TRANSFERENCIA))
      .mockResolvedValue(cerrada);
    accionSimulada.mockResolvedValue(cerrada);
    const usuario = userEvent.setup();
    renderizarComo(ENCARGADA, '/facturas/82');
    const form = await abrirFormulario(usuario, 5);
    await usuario.click(within(form).getByRole('radio', { name: /Marcar como no recibida/ }));
    await completarComunes(usuario, form, '  El banco no muestra el abono  ');

    await usuario.click(within(form).getByRole('button', { name: 'Continuar' }));
    const confirmacion = screen.getByRole('alertdialog');
    expect(confirmacion).toHaveTextContent('factura #82');
    expect(accionSimulada).not.toHaveBeenCalled();
    await usuario.click(within(confirmacion).getByRole('button', { name: 'Sí, registrar' }));

    expect(
      await screen.findByText(
        'La transferencia quedó marcada como no recibida y la excepción se cerró.',
      ),
    ).toBeInTheDocument();
    expect(accionSimulada).toHaveBeenCalledTimes(1);
    expect(accionSimulada.mock.calls[0][0]).toBe(5);
    expect(ultimaSolicitud()).toEqual({
      accion: 'marcar_no_recibida',
      nota: 'El banco no muestra el abono',
      fechaHecho: expect.any(String) as string,
      versionEsperada: 1,
      claveIdempotencia: expect.stringMatching(PATRON_UUID) as string,
    });
    await waitFor(function () {
      expect(facturaSimulada.mock.calls.length).toBeGreaterThanOrEqual(2);
    });
    await waitFor(function () {
      expect(excepcionSimulada.mock.calls.length).toBeGreaterThanOrEqual(2);
    });
    expect(await within(seccion()).findByText('Cerrada: No recibida')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Resolver la excepción #5' })).toBeNull();
  });

  it('entregar el efectivo a la bodega envía quién entrega y quién recibe, y tras la acción permite otra si la API la ofrece', async function () {
    const entregada = detalleExcepcion(EFECTIVO, {
      version: 2,
      custodio: DUENO,
      accionesDisponibles: ['entregar_a_bodega', 'devolver_al_cliente'],
    });
    facturaSimulada.mockResolvedValue(EFECTIVO);
    excepcionSimulada
      .mockResolvedValueOnce(detalleExcepcion(EFECTIVO))
      .mockResolvedValue(entregada);
    accionSimulada.mockResolvedValue(entregada);
    const usuario = userEvent.setup();
    renderizarComo(ENCARGADA, '/facturas/83');
    const form = await abrirFormulario(usuario, 6);
    await usuario.click(
      within(form).getByRole('radio', { name: /Entregar el dinero a la bodega/ }),
    );
    await usuario.selectOptions(
      within(form).getByLabelText('Quién entrega el dinero'),
      String(REPARTIDOR.id),
    );
    await usuario.selectOptions(
      within(form).getByLabelText('Quién lo recibe en la bodega'),
      String(DUENO.id),
    );
    await completarComunes(usuario, form, 'Entregó el efectivo en la bodega');

    await usuario.click(within(form).getByRole('button', { name: 'Continuar' }));
    await usuario.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Sí, registrar' }),
    );

    expect(
      await screen.findByText('Se registró la entrega del dinero a la bodega.'),
    ).toBeInTheDocument();
    expect(ultimaSolicitud()).toMatchObject({
      accion: 'entregar_a_bodega',
      entregadoPorId: REPARTIDOR.id,
      recibidoPorId: DUENO.id,
      versionEsperada: 1,
    });
    expect(ultimaSolicitud()).not.toHaveProperty('medioSalida');
    expect(seccion()).toHaveTextContent('Con Dueño');
    expect(screen.getByRole('button', { name: 'Resolver la excepción #6' })).toBeInTheDocument();
  });

  it('un error del servidor se muestra y conserva lo escrito; un conflicto de versión ofrece recargar', async function () {
    facturaSimulada.mockResolvedValue(EFECTIVO);
    excepcionSimulada.mockResolvedValue(detalleExcepcion(EFECTIVO));
    accionSimulada
      .mockRejectedValueOnce(
        new ErrorApi(409, [
          'Quien recibe el dinero debe tener permiso para resolver pagos anulados',
        ]),
      )
      .mockRejectedValueOnce(
        new ErrorApi(409, ['La excepción cambió'], { message: 'La excepción cambió', version: 3 }),
      );
    const usuario = userEvent.setup();
    renderizarComo(ENCARGADA, '/facturas/83');
    const form = await abrirFormulario(usuario, 6);
    await usuario.click(within(form).getByRole('radio', { name: /Devolver el dinero al cliente/ }));
    await usuario.click(within(form).getByRole('radio', { name: 'Efectivo' }));
    await usuario.selectOptions(
      within(form).getByLabelText('Quién entrega el dinero'),
      String(REPARTIDOR.id),
    );
    await completarComunes(usuario, form, 'Se devolvió en la tienda');
    await usuario.click(within(form).getByRole('button', { name: 'Continuar' }));
    await usuario.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Sí, registrar' }),
    );

    expect(
      await within(screen.getByRole('alertdialog')).findByText(
        'Quien recibe el dinero debe tener permiso para resolver pagos anulados',
      ),
    ).toBeInTheDocument();
    expect(within(form).getByLabelText('Nota')).toHaveValue('Se devolvió en la tienda');
    expect(ultimaSolicitud()).toMatchObject({
      accion: 'devolver_al_cliente',
      medioSalida: 'efectivo',
      entregadoPorId: REPARTIDOR.id,
    });
    const primeraClave = ultimaSolicitud().claveIdempotencia;

    await usuario.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Sí, registrar' }),
    );

    expect(
      await within(screen.getByRole('alertdialog')).findByRole('button', {
        name: 'Recargar detalle',
      }),
    ).toBeInTheDocument();
    expect(ultimaSolicitud().claveIdempotencia).toBe(primeraClave);
    expect(accionSimulada).toHaveBeenCalledTimes(2);
  });
});
