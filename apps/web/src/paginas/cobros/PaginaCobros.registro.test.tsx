import type {
  CobroFactura,
  FacturaPorCobrarListada,
  PaginaFacturasPorCobrar,
  PerfilUsuario,
  RespuestaRegistrarPago,
  SolicitudRegistrarPago,
  UsuarioSesion,
} from '@almacenity/tipos';
import { PERMISOS_POR_ROL } from '@almacenity/tipos';
import { QueryClient } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ErrorApi } from '../../api/cliente';
import {
  clavesFinanzas,
  listarFacturasPorCobrar,
  listarTransferenciasEnRevision,
  obtenerCobroFactura,
  registrarPago,
} from '../../api/finanzas';
import { clavesVentas } from '../../api/ventas';
import { renderizarComo } from '../../pruebas/catalogo';
import { formatearFechaHora } from '../../utilidades/fechas';

vi.mock('../../api/finanzas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/finanzas')>();
  return {
    ...original,
    listarFacturasPorCobrar: vi.fn(),
    obtenerCobroFactura: vi.fn(),
    registrarPago: vi.fn(),
    listarTransferenciasEnRevision: vi.fn(),
  };
});

const listarSimulado = vi.mocked(listarFacturasPorCobrar);
const cobroSimulado = vi.mocked(obtenerCobroFactura);
const registrarSimulado = vi.mocked(registrarPago);
const DISTRIBUIDOR: UsuarioSesion = {
  id: 4,
  nombre: 'Distribuidor de prueba',
  rol: 'distribuidor',
};
const PATRON_UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const TITULO = 'Cobro de la factura #31';

function crearFactura(cambios: Partial<FacturaPorCobrarListada> = {}): FacturaPorCobrarListada {
  return {
    numero: 31,
    fecha: '2026-11-10T15:30:00.000Z',
    fechaVencimiento: null,
    total: 100000,
    saldo: 80000,
    cliente: { id: 4, nombre: 'Tienda La Esquina' },
    pedido: { numero: 57 },
    pagosPendientes: 25000.5,
    disponible: 54999.5,
    totalAbonado: 20000,
    puedeRegistrarCobro: true,
    ...cambios,
  };
}

function crearCobro(cambios: Partial<CobroFactura> = {}): CobroFactura {
  return {
    ...crearFactura(),
    cliente: { id: 4, nombre: 'Tienda La Esquina Centro' },
    pedido: { numero: 58 },
    saldo: 79000.25,
    pagosPendientes: 35789.75,
    disponible: 43210.5,
    totalAbonado: 12345.67,
    planCuotas: null,
    pagos: [
      {
        id: 5,
        monto: 12345.67,
        medio: 'transferencia',
        fecha: '2026-11-11T14:00:00.000Z',
        estado: 'confirmado',
        recibidoPor: { id: 1, nombre: 'Dueño Uno' },
        nota: 'Consignó desde Bancolombia',
        motivo: null,
      },
      {
        id: 6,
        monto: 20000,
        medio: 'efectivo',
        fecha: '2026-11-12T14:00:00.000Z',
        estado: 'cuadrado',
        recibidoPor: { id: 4, nombre: 'Distribuidor de prueba' },
        nota: null,
        motivo: null,
      },
      {
        id: 8,
        monto: 35789.75,
        medio: 'efectivo',
        fecha: '2026-11-13T16:30:00.000Z',
        estado: 'pendiente',
        recibidoPor: { id: 4, nombre: 'Distribuidor de prueba' },
        nota: null,
        motivo: null,
      },
    ],
    ...cambios,
  };
}

function resumenDe(facturas: FacturaPorCobrarListada[]) {
  return {
    totalPorCobrar: facturas.reduce(function (suma, factura) {
      return suma + factura.saldo;
    }, 0),
    antiguedadPromedioDias: facturas.length === 0 ? null : 3,
  };
}

function crearPagina(facturas: FacturaPorCobrarListada[]): PaginaFacturasPorCobrar {
  return {
    facturas,
    total: facturas.length,
    pagina: 1,
    porPagina: 20,
    totalPaginas: 1,
    resumen: resumenDe(facturas),
  };
}

function respuesta(solicitud: SolicitudRegistrarPago): RespuestaRegistrarPago {
  return {
    pago: {
      id: 90,
      monto: solicitud.monto,
      medio: solicitud.medio,
      confirmado: false,
      fecha: '2026-11-18T16:00:00.000Z',
      motivo: null,
    },
    factura: crearFactura({ numero: 31 }),
  };
}

function pendiente<T>() {
  let resolver: (valor: T) => void = function () {};
  const promesa = new Promise<T>(function (resolucion) {
    resolver = resolucion;
  });
  return { promesa, resolver };
}

function normalizar(texto: string | null): string {
  return (texto ?? '').replace(/\s+/g, ' ').trim();
}

function tarjeta(numero = 31) {
  return screen.getByRole('listitem', { name: `Factura #${numero}` });
}

function disparador(numero = 31) {
  return within(tarjeta(numero)).getByRole('button', {
    name: `Registrar abono o pago de la factura #${numero}`,
  });
}

function dialogo() {
  return screen.getByRole('dialog', { name: TITULO });
}

function formulario() {
  return within(dialogo()).getByRole('form', { name: 'Registrar abono de la factura #31' });
}

function campoMonto() {
  return within(formulario()).getByLabelText('Monto cobrado');
}

function campoNota() {
  return within(formulario()).getByLabelText('Nota (opcional)');
}

function pestana(nombre: 'Registrar abono' | 'Historial') {
  return within(dialogo()).getByRole('tab', { name: nombre });
}

function solicitudes(): SolicitudRegistrarPago[] {
  return registrarSimulado.mock.calls.map(function ([, solicitud]) {
    return solicitud;
  });
}

function dato(lista: 'Resumen del cobro' | 'Detalle del cobro', etiqueta: string) {
  const resumen = within(dialogo()).getByLabelText(lista);
  const termino = within(resumen).getByText(etiqueta, { selector: 'dt' });
  return termino.nextElementSibling as HTMLElement;
}

function valor(lista: 'Resumen del cobro' | 'Detalle del cobro', etiqueta: string) {
  return normalizar(dato(lista, etiqueta).textContent);
}

async function abrir(facturas = [crearFactura()], usuario: UsuarioSesion = DISTRIBUIDOR) {
  const eventos = userEvent.setup();
  listarSimulado.mockResolvedValue(crearPagina(facturas));
  renderizarComo(usuario, '/cobros');
  await screen.findByRole('listitem', { name: `Factura #${facturas[0].numero}` });
  return eventos;
}

async function abrirDialogo(usuario: ReturnType<typeof userEvent.setup>) {
  await usuario.click(disparador());
  await within(dialogo()).findByRole('form', { name: 'Registrar abono de la factura #31' });
}

async function completar(
  usuario: ReturnType<typeof userEvent.setup>,
  monto: string | null,
  medio: 'Efectivo' | 'Transferencia' | null,
  nota: string | null = null,
) {
  if (medio !== null) {
    await usuario.click(within(formulario()).getByRole('radio', { name: medio }));
  }
  if (monto !== null) {
    await usuario.clear(campoMonto());
    if (monto !== '') {
      await usuario.type(campoMonto(), monto);
    }
  }
  if (nota !== null) {
    await usuario.clear(campoNota());
    if (nota !== '') {
      await usuario.type(campoNota(), nota);
    }
  }
}

async function enviar(usuario: ReturnType<typeof userEvent.setup>) {
  await usuario.click(within(formulario()).getByRole('button', { name: 'Registrar abono' }));
}

describe('PaginaCobros: registro de cobros en un diálogo', function () {
  beforeEach(function () {
    vi.mocked(listarTransferenciasEnRevision).mockReset();
    vi.mocked(listarTransferenciasEnRevision).mockResolvedValue({ pagos: [] });
    listarSimulado.mockReset();
    cobroSimulado.mockReset();
    cobroSimulado.mockResolvedValue(crearCobro());
    registrarSimulado.mockReset();
    registrarSimulado.mockImplementation(function (_numero, solicitud) {
      return Promise.resolve(respuesta(solicitud));
    });
  });

  afterEach(function () {
    vi.restoreAllMocks();
  });

  describe('abrir y cerrar', function () {
    it('el botón solo aparece en facturas con disponible, con área táctil de 48 px, y no abre nada por sí solo', async function () {
      await abrir([
        crearFactura({ numero: 31 }),
        crearFactura({ numero: 32, pagosPendientes: 80000, disponible: 0 }),
      ]);

      expect(disparador()).toHaveTextContent('Registrar abono o pago');
      expect(disparador().className).toContain('min-h-12');
      expect(disparador()).toHaveAttribute('aria-haspopup', 'dialog');
      expect(within(tarjeta(32)).queryByRole('button')).not.toBeInTheDocument();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(cobroSimulado).not.toHaveBeenCalled();
    });

    it('abre un diálogo modal accesible con la pestaña de abono activa y enfocada', async function () {
      const usuario = await abrir();

      await abrirDialogo(usuario);

      expect(dialogo()).toHaveAttribute('aria-modal', 'true');
      expect(cobroSimulado).toHaveBeenCalledWith(31);
      expect(pestana('Registrar abono')).toHaveAttribute('aria-selected', 'true');
      expect(pestana('Historial')).toHaveAttribute('aria-selected', 'false');
      expect(pestana('Registrar abono')).toHaveFocus();
      expect(within(dialogo()).getByRole('tabpanel', { name: 'Registrar abono' })).toBeVisible();
      expect(campoMonto()).toHaveValue('');
      expect(within(formulario()).getByRole('radio', { name: 'Efectivo' })).not.toBeChecked();
      expect(within(formulario()).getByRole('radio', { name: 'Transferencia' })).not.toBeChecked();
      expect(campoNota()).toHaveValue('');
    });

    it.each([
      [
        'Cancelar',
        async function (usuario: ReturnType<typeof userEvent.setup>) {
          await usuario.click(within(formulario()).getByRole('button', { name: 'Cancelar' }));
        },
      ],
      [
        'el botón Cerrar',
        async function (usuario: ReturnType<typeof userEvent.setup>) {
          await usuario.click(within(dialogo()).getByRole('button', { name: 'Cerrar' }));
        },
      ],
      [
        'Escape',
        async function (usuario: ReturnType<typeof userEvent.setup>) {
          await usuario.keyboard('{Escape}');
        },
      ],
    ])(
      'cerrar con %s no registra nada y devuelve el foco al botón',
      async function (_caso, cerrar) {
        const usuario = await abrir();
        await abrirDialogo(usuario);
        await completar(usuario, '10.000', 'Efectivo', 'Sin enviar');

        await cerrar(usuario);

        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(registrarSimulado).not.toHaveBeenCalled();
        expect(disparador()).toHaveFocus();
        expect(screen.queryByRole('status')).not.toBeInTheDocument();
      },
    );

    it('al reabrir, el formulario empieza vacío', async function () {
      const usuario = await abrir();
      await abrirDialogo(usuario);
      await completar(usuario, '10.000', 'Efectivo', 'Borrador');
      await usuario.keyboard('{Escape}');

      await abrirDialogo(usuario);

      expect(campoMonto()).toHaveValue('');
      expect(campoNota()).toHaveValue('');
      expect(within(formulario()).getByRole('radio', { name: 'Efectivo' })).not.toBeChecked();
    });

    it('el foco no sale del diálogo con Tab', async function () {
      const usuario = await abrir();
      await abrirDialogo(usuario);
      expect(pestana('Registrar abono')).toHaveFocus();

      await usuario.tab({ shift: true });

      expect(dialogo()).toContainElement(document.activeElement as HTMLElement);
      expect(within(formulario()).getByRole('button', { name: 'Cancelar' })).toHaveFocus();

      await usuario.tab();

      expect(pestana('Registrar abono')).toHaveFocus();

      await usuario.tab();

      expect(within(dialogo()).getByRole('button', { name: 'Cerrar' })).toHaveFocus();
    });
  });

  describe('resumen', function () {
    it('muestra los valores de la api sin recalcularlos ni usar los de la lista', async function () {
      const usuario = await abrir();

      await abrirDialogo(usuario);

      expect(
        within(dialogo()).getByRole('heading', { level: 2, name: 'Tienda La Esquina Centro' }),
      ).toBeVisible();
      expect(within(dialogo()).getByText('Pedido #58 · Factura #31')).toBeVisible();
      expect(valor('Resumen del cobro', 'Saldo pendiente')).toBe('$ 79.000,25');
      expect(valor('Resumen del cobro', 'Ya pagado')).toBe('$ 12.345,67');
      expect(valor('Detalle del cobro', 'Pagos pendientes')).toBe('$ 35.789,75');
      expect(valor('Detalle del cobro', 'Disponible para cobrar')).toBe('$ 43.210,5');
    });

    it('la barra superior reúne las pestañas y Cerrar, y debajo van cliente, pedido y resumen', async function () {
      const usuario = await abrir();

      await abrirDialogo(usuario);

      const barra = within(dialogo()).getByRole('tablist', { name: 'Cobro' }).parentElement!;
      expect(
        within(barra)
          .getAllByRole('tab')
          .map(function (tab) {
            return tab.textContent;
          }),
      ).toEqual(['Registrar abono', 'Historial']);
      expect(within(barra).getByRole('button', { name: 'Cerrar' })).toBeInTheDocument();
      expect(within(dialogo()).queryByRole('heading', { name: TITULO })).not.toBeInTheDocument();
      const cliente = within(dialogo()).getByRole('heading', { name: 'Tienda La Esquina Centro' });
      const resumen = within(dialogo()).getByLabelText('Resumen del cobro');
      const detalle = within(dialogo()).getByLabelText('Detalle del cobro');
      expect(
        barra.compareDocumentPosition(cliente) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(
        cliente.compareDocumentPosition(resumen) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(
        resumen.compareDocumentPosition(detalle) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });

    it('Saldo pendiente y Ya pagado son el resumen principal y el resto queda en segundo nivel', async function () {
      const usuario = await abrir();

      await abrirDialogo(usuario);

      const resumen = within(dialogo()).getByLabelText('Resumen del cobro');
      expect(
        within(resumen)
          .getAllByRole('term')
          .map(function (termino) {
            return termino.textContent;
          }),
      ).toEqual(['Saldo pendiente', 'Ya pagado']);
      for (const etiqueta of ['Saldo pendiente', 'Ya pagado']) {
        expect(dato('Resumen del cobro', etiqueta).className).toContain('text-titulo');
      }
      const detalle = within(dialogo()).getByLabelText('Detalle del cobro');
      expect(detalle.className).toContain('text-cuerpo-pequeno');
      expect(detalle.className).not.toContain('text-titulo');
      expect(within(dialogo()).getByRole('tabpanel', { name: 'Registrar abono' })).toContainElement(
        detalle,
      );
      expect(
        within(dialogo()).getByRole('tabpanel', { name: 'Registrar abono' }),
      ).not.toContainElement(resumen);
    });

    it('el formulario sigue el orden medio, monto, pagar disponible, nota y confirmación', async function () {
      const usuario = await abrir();

      await abrirDialogo(usuario);

      const orden = [
        within(formulario()).getByRole('group', { name: 'Medio de pago' }),
        campoMonto(),
        within(formulario()).getByRole('button', { name: /^Pagar saldo disponible/ }),
        campoNota(),
        within(formulario()).getByRole('button', { name: 'Registrar abono' }),
      ];
      for (let indice = 1; indice < orden.length; indice += 1) {
        expect(
          orden[indice - 1].compareDocumentPosition(orden[indice]) &
            Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();
      }
    });

    it('mientras carga lo anuncia y si falla permite reintentar', async function () {
      const usuario = await abrir();
      const espera = pendiente<CobroFactura>();
      cobroSimulado
        .mockReturnValueOnce(espera.promesa)
        .mockRejectedValueOnce(new ErrorApi(500, ['No se pudo cargar']));

      await usuario.click(disparador());
      expect(within(dialogo()).getAllByText('Cargando el cobro…')[0]).toBeVisible();
      espera.resolver(crearCobro({ disponible: 0, pagosPendientes: 79000.25 }));
      expect(
        await within(dialogo()).findByText(
          'Los pagos pendientes ya cubren el saldo; no se puede registrar otro cobro.',
        ),
      ).toBeVisible();
      expect(within(dialogo()).queryByRole('form')).not.toBeInTheDocument();
      await usuario.keyboard('{Escape}');

      await usuario.click(disparador());
      const alerta = await within(dialogo()).findAllByText('No se pudo cargar');
      expect(alerta[0]).toBeVisible();
      await usuario.click(within(dialogo()).getAllByRole('button', { name: 'Reintentar' })[0]);
      expect(await within(dialogo()).findByRole('form')).toBeInTheDocument();
    });
  });

  describe('pestañas', function () {
    it('Historial muestra todos los pagos con monto, medio, fecha, estado, recibido por y nota', async function () {
      const usuario = await abrir();
      await abrirDialogo(usuario);

      await usuario.click(pestana('Historial'));

      expect(pestana('Historial')).toHaveAttribute('aria-selected', 'true');
      expect(within(dialogo()).getByRole('tabpanel', { name: 'Historial' })).toBeVisible();
      expect(within(dialogo()).queryByRole('tabpanel', { name: 'Registrar abono' })).toBeNull();
      const pagos = within(
        within(dialogo()).getByRole('list', { name: 'Historial de pagos' }),
      ).getAllByRole('listitem');
      expect(pagos).toHaveLength(3);
      expect(normalizar(pagos[0].textContent)).toBe(
        normalizar(
          `$ 12.345,67ConfirmadoTransferencia · ${formatearFechaHora('2026-11-11T14:00:00.000Z')}Consignó desde BancolombiaRecibido por Dueño Uno`,
        ),
      );
      expect(normalizar(pagos[1].textContent)).toBe(
        normalizar(
          `$ 20.000CuadradoEfectivo · ${formatearFechaHora('2026-11-12T14:00:00.000Z')}Recibido por Distribuidor de prueba`,
        ),
      );
      expect(normalizar(pagos[2].textContent)).toBe(
        normalizar(
          `$ 35.789,75PendienteEfectivo · ${formatearFechaHora('2026-11-13T16:30:00.000Z')}Recibido por Distribuidor de prueba`,
        ),
      );
      expect(within(pagos[0]).getByText('Recibido por', { exact: false })).toHaveTextContent(
        'Recibido por Dueño Uno',
      );
      expect(within(dialogo()).queryByText(/Recibió/)).not.toBeInTheDocument();
      expect(within(pagos[1]).queryByText('Consignó desde Bancolombia')).not.toBeInTheDocument();
    });

    it('sin pagos muestra un estado vacío', async function () {
      cobroSimulado.mockResolvedValue(crearCobro({ pagos: [], totalAbonado: 0 }));
      const usuario = await abrir();
      await abrirDialogo(usuario);

      await usuario.click(pestana('Historial'));

      expect(
        within(dialogo()).getByText('Esta factura aún no tiene pagos registrados'),
      ).toBeVisible();
    });

    it('las flechas cambian de pestaña y los datos escritos se conservan', async function () {
      const usuario = await abrir();
      await abrirDialogo(usuario);
      await completar(usuario, '10.000', 'Transferencia', 'Borrador');
      pestana('Registrar abono').focus();

      await usuario.keyboard('{ArrowRight}');
      expect(pestana('Historial')).toHaveFocus();
      expect(pestana('Historial')).toHaveAttribute('aria-selected', 'true');

      await usuario.keyboard('{ArrowLeft}');
      expect(pestana('Registrar abono')).toHaveAttribute('aria-selected', 'true');
      expect(campoMonto()).toHaveValue('10.000');
      expect(campoNota()).toHaveValue('Borrador');
      expect(within(formulario()).getByRole('radio', { name: 'Transferencia' })).toBeChecked();
    });
  });

  describe('monto', function () {
    it('Pagar saldo disponible usa el disponible de la api, no el saldo', async function () {
      const usuario = await abrir();
      await abrirDialogo(usuario);

      await usuario.click(
        within(formulario()).getByRole('button', { name: /^Pagar saldo disponible/ }),
      );
      expect(campoMonto()).toHaveValue('43.210,5');
      await completar(usuario, null, 'Efectivo');
      await enviar(usuario);

      await waitFor(function () {
        expect(solicitudes()).toHaveLength(1);
      });
      expect(registrarSimulado.mock.calls[0][0]).toBe(31);
      expect(solicitudes()[0]).toEqual({
        monto: 43210.5,
        medio: 'efectivo',
        claveIdempotencia: expect.stringMatching(PATRON_UUID_V4) as string,
      });
    });

    it.each([
      ['un cobro parcial', '20.000', 20000],
      ['un monto con dos decimales', '1.234,56', 1234.56],
      ['un centavo', '0,01', 0.01],
    ])('acepta %s', async function (_caso, monto, esperado) {
      const usuario = await abrir();
      await abrirDialogo(usuario);

      await completar(usuario, monto, 'Transferencia');
      await enviar(usuario);

      await waitFor(function () {
        expect(solicitudes()).toHaveLength(1);
      });
      expect(solicitudes()[0]).toMatchObject({ monto: esperado, medio: 'transferencia' });
    });

    it.each([
      [
        'más que el disponible de la api',
        '43.210,51',
        'El monto no puede superar lo disponible ($ 43.210,5)',
      ],
      [
        'el disponible de la lista',
        '54.999,5',
        'El monto no puede superar lo disponible ($ 43.210,5)',
      ],
      ['cero', '0', 'El monto debe ser mayor que 0'],
      ['tres decimales', '10,555', 'Escribe un monto válido, con máximo 2 decimales'],
      ['vacío', '', 'Escribe un monto válido, con máximo 2 decimales'],
    ])('rechaza %s sin enviar', async function (_caso, monto, mensaje) {
      const usuario = await abrir();
      await abrirDialogo(usuario);

      await completar(usuario, monto, 'Efectivo');
      await enviar(usuario);

      expect(campoMonto()).toHaveAttribute('aria-invalid', 'true');
      const idDescripcion = campoMonto().getAttribute('aria-describedby') ?? '';
      expect(normalizar(document.getElementById(idDescripcion)?.textContent ?? null)).toBe(
        normalizar(mensaje),
      );
      expect(registrarSimulado).not.toHaveBeenCalled();

      await completar(usuario, '100', null);
      expect(campoMonto()).not.toHaveAttribute('aria-invalid');
    });

    it('exige elegir el medio de pago', async function () {
      const usuario = await abrir();
      await abrirDialogo(usuario);

      await completar(usuario, '1.000', null);
      await enviar(usuario);

      expect(
        within(formulario()).getByRole('group', { name: 'Medio de pago' }),
      ).toHaveAccessibleDescription('Elige el medio de pago');
      expect(registrarSimulado).not.toHaveBeenCalled();

      await completar(usuario, null, 'Efectivo');
      expect(within(formulario()).queryByText('Elige el medio de pago')).not.toBeInTheDocument();
    });
  });

  describe('nota', function () {
    it('envía la nota recortada', async function () {
      const usuario = await abrir();
      await abrirDialogo(usuario);

      await completar(usuario, '10.000', 'Efectivo', '  Pagó con billetes de 50  ');
      await enviar(usuario);

      await waitFor(function () {
        expect(solicitudes()).toHaveLength(1);
      });
      expect(solicitudes()[0]).toEqual({
        monto: 10000,
        medio: 'efectivo',
        claveIdempotencia: expect.stringMatching(PATRON_UUID_V4) as string,
        nota: 'Pagó con billetes de 50',
      });
    });

    it('una nota vacía o solo con espacios no se envía', async function () {
      const usuario = await abrir();
      await abrirDialogo(usuario);

      await completar(usuario, '10.000', 'Efectivo', '    ');
      await enviar(usuario);

      await waitFor(function () {
        expect(solicitudes()).toHaveLength(1);
      });
      expect(solicitudes()[0]).not.toHaveProperty('nota');
    });

    it('limita la nota a 500 caracteres con contador y rechaza una más larga sin enviar', async function () {
      const usuario = await abrir();
      await abrirDialogo(usuario);
      expect(campoNota()).toHaveAttribute('maxLength', '500');

      await completar(usuario, '10.000', 'Efectivo');
      fireEvent.change(campoNota(), { target: { value: 'a'.repeat(501) } });
      expect(within(formulario()).getByText('501/500')).toBeInTheDocument();
      await enviar(usuario);

      expect(campoNota()).toHaveAttribute('aria-invalid', 'true');
      expect(campoNota()).toHaveAccessibleDescription(
        '501/500 La nota no puede tener más de 500 caracteres',
      );
      expect(registrarSimulado).not.toHaveBeenCalled();

      fireEvent.change(campoNota(), { target: { value: ` ${'a'.repeat(500)} ` } });
      expect(campoNota()).not.toHaveAttribute('aria-invalid');
      await enviar(usuario);

      await waitFor(function () {
        expect(solicitudes()).toHaveLength(1);
      });
      expect(solicitudes()[0].nota).toBe('a'.repeat(500));
    });
  });

  describe('errores y reintento', function () {
    it('muestra el error de la api, conserva los campos y reintenta con la misma clave', async function () {
      const usuario = await abrir();
      registrarSimulado
        .mockRejectedValueOnce(new ErrorApi(500, ['Error del servidor']))
        .mockRejectedValueOnce(new ErrorApi(503, ['No se pudo conectar con el servidor']));
      await abrirDialogo(usuario);
      await completar(usuario, '20.000', 'Transferencia', 'Abono de prueba');

      await enviar(usuario);
      expect(await within(formulario()).findByRole('alert')).toHaveTextContent(
        'Error del servidor',
      );
      expect(campoMonto()).toHaveValue('20.000');
      expect(campoNota()).toHaveValue('Abono de prueba');
      expect(within(formulario()).getByRole('radio', { name: 'Transferencia' })).toBeChecked();

      await enviar(usuario);
      expect(await within(formulario()).findByRole('alert')).toHaveTextContent(
        'No se pudo conectar con el servidor',
      );
      await enviar(usuario);

      await waitFor(function () {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      });
      expect(solicitudes()).toHaveLength(3);
      expect(solicitudes()[1]).toEqual(solicitudes()[0]);
      expect(solicitudes()[2]).toEqual(solicitudes()[0]);
      expect(solicitudes()[0].claveIdempotencia).toMatch(PATRON_UUID_V4);
    });

    it('un 409 se muestra y el diálogo sigue abierto', async function () {
      const usuario = await abrir();
      registrarSimulado.mockRejectedValueOnce(
        new ErrorApi(409, ['El pago supera lo que falta por cobrar de la factura ($ 500)']),
      );
      await abrirDialogo(usuario);
      await completar(usuario, '1.000', 'Efectivo');

      await enviar(usuario);

      expect(await within(formulario()).findByRole('alert')).toHaveTextContent(
        'El pago supera lo que falta por cobrar de la factura ($ 500)',
      );
      expect(dialogo()).toBeInTheDocument();
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });

    it.each([
      ['el monto', '25.000', 'Transferencia', 'Abono'],
      ['el medio', '20.000', 'Efectivo', 'Abono'],
      ['la nota', '20.000', 'Transferencia', 'Otra nota'],
    ] as const)(
      'si cambia %s después de un error usa una clave nueva',
      async function (_caso, monto, medio, nota) {
        const usuario = await abrir();
        registrarSimulado.mockRejectedValueOnce(new ErrorApi(500, ['Error del servidor']));
        await abrirDialogo(usuario);
        await completar(usuario, '20.000', 'Transferencia', 'Abono');
        await enviar(usuario);
        await within(formulario()).findByRole('alert');

        await completar(usuario, monto, medio, nota);
        await enviar(usuario);

        await waitFor(function () {
          expect(solicitudes()).toHaveLength(2);
        });
        expect(solicitudes()[1].claveIdempotencia).not.toBe(solicitudes()[0].claveIdempotencia);
        expect(solicitudes()[1].claveIdempotencia).toMatch(PATRON_UUID_V4);
      },
    );

    it('la misma nota con otros espacios o el mismo monto escrito distinto conserva la clave', async function () {
      const usuario = await abrir();
      registrarSimulado.mockRejectedValueOnce(new ErrorApi(500, ['Error del servidor']));
      await abrirDialogo(usuario);
      await completar(usuario, '20.000', 'Efectivo', 'Abono');
      await enviar(usuario);
      await within(formulario()).findByRole('alert');

      await completar(usuario, '20000,00', null, '  Abono ');
      await enviar(usuario);

      await waitFor(function () {
        expect(solicitudes()).toHaveLength(2);
      });
      expect(solicitudes()[1]).toEqual(solicitudes()[0]);
    });
  });

  describe('envíos duplicados', function () {
    it('mientras procesa bloquea campos, envío y cierre, y no duplica con doble clic ni Enter', async function () {
      const usuario = await abrir();
      const espera = pendiente<RespuestaRegistrarPago>();
      registrarSimulado.mockReturnValueOnce(espera.promesa);
      await abrirDialogo(usuario);
      await completar(usuario, '10.000', 'Transferencia', 'Nota');

      await usuario.dblClick(within(formulario()).getByRole('button', { name: 'Registrar abono' }));
      fireEvent.submit(formulario());

      expect(within(formulario()).getByRole('button', { name: 'Registrando…' })).toBeDisabled();
      expect(within(formulario()).getByRole('button', { name: 'Cancelar' })).toBeDisabled();
      expect(within(dialogo()).getByRole('button', { name: 'Cerrar' })).toBeDisabled();
      expect(within(formulario()).getByRole('radio', { name: 'Efectivo' })).toBeDisabled();
      expect(campoMonto()).toBeDisabled();
      expect(campoNota()).toBeDisabled();
      expect(
        within(formulario()).getByRole('button', { name: /^Pagar saldo disponible/ }),
      ).toBeDisabled();
      fireEvent.keyDown(dialogo(), { key: 'Escape' });
      expect(dialogo()).toBeInTheDocument();
      expect(registrarSimulado).toHaveBeenCalledTimes(1);

      espera.resolver(respuesta({ monto: 10000, medio: 'transferencia', claveIdempotencia: 'x' }));

      expect(await screen.findByRole('status')).toBeInTheDocument();
      expect(registrarSimulado).toHaveBeenCalledTimes(1);
    });

    it('dos envíos en el mismo instante generan una sola solicitud', async function () {
      const usuario = await abrir();
      const espera = pendiente<RespuestaRegistrarPago>();
      registrarSimulado.mockReturnValueOnce(espera.promesa);
      await abrirDialogo(usuario);
      await completar(usuario, '10.000', 'Efectivo');

      act(function () {
        fireEvent.submit(formulario());
        fireEvent.submit(formulario());
      });

      await waitFor(function () {
        expect(registrarSimulado).toHaveBeenCalled();
      });
      expect(registrarSimulado).toHaveBeenCalledTimes(1);
      espera.resolver(respuesta({ monto: 10000, medio: 'efectivo', claveIdempotencia: 'x' }));
      await screen.findByRole('status');
    });
  });

  describe('éxito', function () {
    it('cierra el diálogo, anuncia el cobro, invalida las consultas y al reabrir recarga el historial', async function () {
      const invalidar = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
      const usuario = await abrir();
      await abrirDialogo(usuario);
      listarSimulado.mockResolvedValue(
        crearPagina([crearFactura({ pagosPendientes: 70000, disponible: 10000 })]),
      );
      await completar(usuario, '10.000', 'Efectivo', 'Primer abono');

      await enviar(usuario);

      expect(await screen.findByRole('status')).toHaveTextContent(
        'Cobro de $ 10.000 en efectivo registrado en la factura #31. Quedó confirmado a tu nombre y el saldo de la factura ya bajó.',
      );
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      const claves = invalidar.mock.calls.map(function ([filtro]) {
        return filtro?.queryKey;
      });
      expect(claves).toEqual(
        expect.arrayContaining([
          clavesFinanzas.facturasPorCobrar,
          clavesFinanzas.cobroFactura(31),
          clavesVentas.factura(31),
          clavesVentas.facturas,
        ]),
      );
      expect(claves).not.toContainEqual(clavesFinanzas.transferenciasPendientes);
      await waitFor(function () {
        expect(listarSimulado).toHaveBeenCalledTimes(2);
      });

      cobroSimulado.mockResolvedValue(
        crearCobro({
          pagos: [
            ...crearCobro().pagos,
            {
              id: 90,
              monto: 10000,
              medio: 'efectivo',
              fecha: '2026-11-18T16:00:00.000Z',
              estado: 'pendiente',
              recibidoPor: { id: 4, nombre: 'Distribuidor de prueba' },
              nota: 'Primer abono',
              motivo: null,
            },
          ],
        }),
      );
      await usuario.click(disparador());
      await usuario.click(pestana('Historial'));

      expect(await within(dialogo()).findByText('Primer abono')).toBeVisible();
      expect(cobroSimulado.mock.calls.length).toBeGreaterThanOrEqual(2);
    });

    it('una transferencia invalida las transferencias pendientes', async function () {
      const invalidar = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
      const usuario = await abrir();
      await abrirDialogo(usuario);
      await completar(usuario, '10.000', 'Transferencia');

      await enviar(usuario);
      await screen.findByRole('status');

      const claves = invalidar.mock.calls.map(function ([filtro]) {
        return filtro?.queryKey;
      });
      expect(claves).toContainEqual(clavesFinanzas.transferenciasPendientes);
      expect(claves).toContainEqual(clavesFinanzas.facturasPorCobrar);
    });

    it('un cobro nuevo después de un éxito usa una clave distinta', async function () {
      const usuario = await abrir();
      await abrirDialogo(usuario);
      await completar(usuario, '10.000', 'Efectivo');
      await enviar(usuario);
      await screen.findByRole('status');

      await abrirDialogo(usuario);
      await completar(usuario, '10.000', 'Efectivo');
      await enviar(usuario);

      await waitFor(function () {
        expect(solicitudes()).toHaveLength(2);
      });
      expect(solicitudes()[1].claveIdempotencia).not.toBe(solicitudes()[0].claveIdempotencia);
    });
  });

  describe('permisos', function () {
    it.each([
      ['el dueño', { id: 1, nombre: 'Dueño', rol: 'dueno' } as UsuarioSesion],
      ['la encargada', { id: 2, nombre: 'Encargada', rol: 'encargada' } as UsuarioSesion],
      [
        'el desarrollador',
        { id: 9, nombre: 'Desarrollador', rol: 'desarrollador' } as UsuarioSesion,
      ],
    ])(
      '%s con cobros.registrar_todos abre el diálogo de esa factura',
      async function (_caso, usuario) {
        const eventos = await abrir([crearFactura()], usuario);

        await eventos.click(disparador());

        expect(await within(dialogo()).findByRole('form')).toBeInTheDocument();
        expect(cobroSimulado).toHaveBeenCalledWith(31);
      },
    );

    it('sin cobros.registrar ni cobros.registrar_todos no ve el botón ni el diálogo', async function () {
      const soloConsulta: PerfilUsuario = {
        id: 3,
        nombre: 'Consulta',
        rol: 'empacador',
        permisos: [...PERMISOS_POR_ROL.empacador, 'cobros.ver_todos'],
      };
      await abrir([crearFactura({ puedeRegistrarCobro: false })], soloConsulta);

      expect(within(tarjeta()).queryByRole('button')).not.toBeInTheDocument();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(cobroSimulado).not.toHaveBeenCalled();
    });
  });

  describe('motivo del pago', function () {
    const REFERENCIA = {
      numero: 2,
      fecha: '2026-12-15',
      vencimiento: '2026-12-16T04:59:59.999Z',
      monto: 25000,
      saldo: 25000,
      porCobrar: 20000,
    };

    function conReferencia(cambios: Partial<CobroFactura> = {}) {
      return crearCobro({
        planCuotas: {
          periodicidad: 'mensual',
          numeroCuotas: 3,
          fechaInicio: '2026-11-15',
          cuotas: [],
          referencia: REFERENCIA,
        },
        ...cambios,
      });
    }

    function campoMotivo() {
      return within(formulario()).queryByLabelText('Motivo del pago');
    }

    async function escribirMotivo(usuario: ReturnType<typeof userEvent.setup>, texto: string) {
      const campo = campoMotivo() as HTMLElement;
      await usuario.clear(campo);
      await usuario.type(campo, texto);
    }

    it('un monto menor que lo que falta de la cuota exige motivo y no envía sin él', async function () {
      cobroSimulado.mockResolvedValue(conReferencia());
      const usuario = await abrir();
      await abrirDialogo(usuario);
      await completar(usuario, '15.000', 'Efectivo');

      const campo = campoMotivo();
      expect(campo).toBeRequired();
      expect(campo).toHaveAttribute('aria-required', 'true');
      expect(normalizar(within(formulario()).getByText(/Falta por cobrar/).textContent)).toBe(
        'Falta por cobrar $ 20.000 de la cuota 2. Explica por qué se paga menos.',
      );
      await enviar(usuario);

      expect(
        await within(formulario()).findByText(
          'Indica el motivo: el monto es menor que lo que falta por cobrar de la cuota',
        ),
      ).toBeInTheDocument();
      expect(campo).toHaveAttribute('aria-invalid', 'true');
      expect(registrarSimulado).not.toHaveBeenCalled();
      expect(campoMonto()).toHaveValue('15.000');
    });

    it('envía el motivo recortado separado de la nota', async function () {
      cobroSimulado.mockResolvedValue(conReferencia());
      const usuario = await abrir();
      await abrirDialogo(usuario);
      await completar(usuario, '15.000', 'Transferencia', 'Consignó desde Bancolombia');
      await escribirMotivo(usuario, '  Abono acordado  ');

      await enviar(usuario);

      await waitFor(function () {
        expect(registrarSimulado).toHaveBeenCalledTimes(1);
      });
      expect(solicitudes()[0]).toEqual({
        monto: 15000,
        medio: 'transferencia',
        claveIdempotencia: expect.stringMatching(PATRON_UUID_V4) as unknown as string,
        nota: 'Consignó desde Bancolombia',
        motivo: 'Abono acordado',
      });
    });

    it.each([
      ['un monto igual a lo que falta de la cuota', conReferencia, '20.000'],
      ['un monto mayor', conReferencia, '20.000,01'],
      ['una factura sin plan', crearCobro, '1.000'],
    ])('con %s no muestra el motivo ni lo envía', async function (_caso, cobro, monto) {
      cobroSimulado.mockResolvedValue(cobro());
      const usuario = await abrir();
      await abrirDialogo(usuario);
      await completar(usuario, monto, 'Efectivo');

      expect(campoMotivo()).not.toBeInTheDocument();
      await enviar(usuario);

      await waitFor(function () {
        expect(registrarSimulado).toHaveBeenCalledTimes(1);
      });
      expect(solicitudes()[0]).not.toHaveProperty('motivo');
    });

    it('limita el motivo a 500 caracteres y rechaza uno más largo sin enviar', async function () {
      cobroSimulado.mockResolvedValue(conReferencia());
      const usuario = await abrir();
      await abrirDialogo(usuario);
      await completar(usuario, '15.000', 'Efectivo');

      expect(campoMotivo()).toHaveAttribute('maxlength', '500');
      fireEvent.change(campoMotivo() as HTMLElement, { target: { value: 'a'.repeat(501) } });
      await enviar(usuario);

      expect(
        await within(formulario()).findByText('El motivo no puede tener más de 500 caracteres'),
      ).toBeInTheDocument();
      expect(registrarSimulado).not.toHaveBeenCalled();
    });

    it('un reintento con el mismo motivo conserva la clave y cambiar el motivo la renueva', async function () {
      cobroSimulado.mockResolvedValue(conReferencia());
      registrarSimulado
        .mockRejectedValueOnce(new ErrorApi(500, ['Error del servidor']))
        .mockRejectedValueOnce(new ErrorApi(500, ['Error del servidor']));
      const usuario = await abrir();
      await abrirDialogo(usuario);
      await completar(usuario, '15.000', 'Efectivo');
      await escribirMotivo(usuario, 'Abono acordado');

      await enviar(usuario);
      await within(formulario()).findByRole('alert');
      expect(campoMotivo()).toHaveValue('Abono acordado');
      await escribirMotivo(usuario, ' Abono acordado ');
      await enviar(usuario);
      await waitFor(function () {
        expect(registrarSimulado).toHaveBeenCalledTimes(2);
      });
      await escribirMotivo(usuario, 'Otro motivo');
      await enviar(usuario);

      await waitFor(function () {
        expect(registrarSimulado).toHaveBeenCalledTimes(3);
      });
      expect(solicitudes()[1]).toEqual(solicitudes()[0]);
      expect(solicitudes()[2].motivo).toBe('Otro motivo');
      expect(solicitudes()[2].claveIdempotencia).not.toBe(solicitudes()[0].claveIdempotencia);
    });

    const MENSAJE_SERVIDOR_MOTIVO =
      'El pago es menor que lo que falta por cobrar de la cuota 2 ($ 20.000); indica el motivo';

    it('si el servidor exige motivo, recarga la referencia, conserva el formulario y reenvía con otra clave', async function () {
      const recarga = pendiente<CobroFactura>();
      cobroSimulado
        .mockResolvedValueOnce(crearCobro())
        .mockReturnValueOnce(recarga.promesa)
        .mockResolvedValue(conReferencia());
      registrarSimulado.mockRejectedValueOnce(new ErrorApi(400, [MENSAJE_SERVIDOR_MOTIVO]));
      const usuario = await abrir();
      await abrirDialogo(usuario);
      await completar(usuario, '15.000', 'Transferencia', 'Consignó desde Bancolombia');
      expect(campoMotivo()).not.toBeInTheDocument();

      await enviar(usuario);

      expect(await within(formulario()).findByRole('alert')).toHaveTextContent(
        MENSAJE_SERVIDOR_MOTIVO,
      );
      expect(
        await within(formulario()).findByRole('button', { name: 'Actualizando cobro…' }),
      ).toBeDisabled();
      fireEvent.submit(formulario());
      expect(registrarSimulado).toHaveBeenCalledTimes(1);
      expect(campoMotivo()).not.toBeInTheDocument();

      await act(async function () {
        recarga.resolver(conReferencia());
        await recarga.promesa;
      });

      expect(await within(formulario()).findByLabelText('Motivo del pago')).toBeRequired();
      expect(within(formulario()).getByRole('button', { name: 'Registrar abono' })).toBeEnabled();
      expect(cobroSimulado).toHaveBeenCalledTimes(2);
      expect(campoMonto()).toHaveValue('15.000');
      expect(campoNota()).toHaveValue('Consignó desde Bancolombia');
      expect(within(formulario()).getByRole('radio', { name: 'Transferencia' })).toBeChecked();
      await escribirMotivo(usuario, 'Abono acordado');
      await enviar(usuario);

      await waitFor(function () {
        expect(registrarSimulado).toHaveBeenCalledTimes(2);
      });
      expect(solicitudes()[0]).not.toHaveProperty('motivo');
      expect(solicitudes()[1]).toMatchObject({
        monto: 15000,
        medio: 'transferencia',
        nota: 'Consignó desde Bancolombia',
        motivo: 'Abono acordado',
      });
      expect(solicitudes()[1].claveIdempotencia).not.toBe(solicitudes()[0].claveIdempotencia);
    });

    it('si falla la actualización del cobro conserva el formulario, bloquea el envío y permite reintentar', async function () {
      cobroSimulado
        .mockResolvedValueOnce(crearCobro())
        .mockRejectedValueOnce(new ErrorApi(503, ['No se pudo conectar con el servidor']))
        .mockResolvedValue(conReferencia());
      registrarSimulado.mockRejectedValueOnce(new ErrorApi(400, [MENSAJE_SERVIDOR_MOTIVO]));
      const usuario = await abrir();
      await abrirDialogo(usuario);
      await completar(usuario, '15.000', 'Transferencia', 'Consignó desde Bancolombia');

      await enviar(usuario);

      const aviso = await within(formulario()).findByText(
        'No se pudo actualizar el cobro de la factura. Actualízalo para ver lo que falta de la cuota y continuar con el pago.',
      );
      expect(within(formulario()).getByText(MENSAJE_SERVIDOR_MOTIVO)).toBeInTheDocument();
      expect(within(formulario()).getByRole('button', { name: 'Registrar abono' })).toBeDisabled();
      fireEvent.submit(formulario());
      expect(registrarSimulado).toHaveBeenCalledTimes(1);
      expect(campoMotivo()).not.toBeInTheDocument();
      expect(campoMonto()).toHaveValue('15.000');
      expect(campoNota()).toHaveValue('Consignó desde Bancolombia');
      expect(within(formulario()).getByRole('radio', { name: 'Transferencia' })).toBeChecked();

      await usuario.click(within(formulario()).getByRole('button', { name: 'Actualizar cobro' }));

      expect(await within(formulario()).findByLabelText('Motivo del pago')).toBeRequired();
      expect(aviso).not.toBeInTheDocument();
      expect(cobroSimulado).toHaveBeenCalledTimes(3);
      expect(within(formulario()).getByRole('button', { name: 'Registrar abono' })).toBeEnabled();
      await escribirMotivo(usuario, 'Abono acordado');
      await enviar(usuario);

      await waitFor(function () {
        expect(registrarSimulado).toHaveBeenCalledTimes(2);
      });
      expect(solicitudes()[1]).toMatchObject({
        monto: 15000,
        nota: 'Consignó desde Bancolombia',
        motivo: 'Abono acordado',
      });
    });

    it('otro error 400 se muestra sin recargar la referencia ni pedir motivo', async function () {
      registrarSimulado.mockRejectedValueOnce(
        new ErrorApi(400, ['El monto debe ser un número con máximo 2 decimales']),
      );
      const usuario = await abrir();
      await abrirDialogo(usuario);
      await completar(usuario, '15.000', 'Efectivo');

      await enviar(usuario);

      expect(await within(formulario()).findByRole('alert')).toHaveTextContent(
        'El monto debe ser un número con máximo 2 decimales',
      );
      expect(cobroSimulado).toHaveBeenCalledTimes(1);
      expect(campoMotivo()).not.toBeInTheDocument();
      expect(campoMonto()).toHaveValue('15.000');
    });

    it('el historial muestra el motivo separado de la nota y nada para un pago sin motivo', async function () {
      const base = crearCobro();
      cobroSimulado.mockResolvedValue(
        crearCobro({
          pagos: [{ ...base.pagos[0], motivo: 'Abono acordado' }, base.pagos[1]],
        }),
      );
      const usuario = await abrir();
      await abrirDialogo(usuario);

      await usuario.click(pestana('Historial'));

      const pagos = within(
        within(dialogo()).getByRole('list', { name: 'Historial de pagos' }),
      ).getAllByRole('listitem');
      expect(within(pagos[0]).getByText('Consignó desde Bancolombia')).toBeInTheDocument();
      expect(
        normalizar(within(pagos[0]).getByText('Motivo:').parentElement?.textContent ?? ''),
      ).toBe('Motivo: Abono acordado');
      expect(within(pagos[1]).queryByText('Motivo:')).not.toBeInTheDocument();
    });
  });
});
