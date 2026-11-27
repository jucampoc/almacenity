import type {
  CobroFactura,
  DetalleFacturaInterna,
  FacturaPorCobrar,
  RespuestaRegistrarPago,
} from '@almacenity/tipos';
import { PERMISOS_ROL_PREDETERMINADO } from '@almacenity/tipos';
import { QueryClient } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ErrorApi } from '../../api/cliente';
import { clavesFinanzas, obtenerCobroFactura, registrarPago } from '../../api/finanzas';
import { obtenerFactura } from '../../api/ventas';
import { renderizarComo } from '../../pruebas/catalogo';
import { formatearPesos } from '../../utilidades/formato';
import type { UsuarioDePrueba } from '../../pruebas/sesion';

vi.mock('../../api/finanzas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/finanzas')>();
  return { ...original, obtenerCobroFactura: vi.fn(), registrarPago: vi.fn() };
});

vi.mock('../../api/ventas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/ventas')>();
  return { ...original, obtenerFactura: vi.fn() };
});

const obtenerSimulado = vi.mocked(obtenerFactura);
const cobroSimulado = vi.mocked(obtenerCobroFactura);
const registrarSimulado = vi.mocked(registrarPago);

const DUENO: UsuarioDePrueba = { id: 1, nombre: 'Dueño', rolPredeterminado: 'dueno' };
const ENCARGADA: UsuarioDePrueba = { id: 2, nombre: 'Encargada', rolPredeterminado: 'encargada' };
const DESARROLLADOR: UsuarioDePrueba = {
  id: 9,
  nombre: 'Desarrollador',
  rolPredeterminado: 'desarrollador',
};
const SOLO_CONSULTA: UsuarioDePrueba = {
  id: 3,
  nombre: 'Empacador',
  rolPredeterminado: 'empacador',
  permisos: [...PERMISOS_ROL_PREDETERMINADO.empacador, 'facturas.ver', 'cobros.ver_todos'],
};
const ENCARGADA_SIN_COBRO: UsuarioDePrueba = {
  ...ENCARGADA,
  permisos: PERMISOS_ROL_PREDETERMINADO.encargada.filter(function (permiso) {
    return permiso !== 'cobros.registrar_todos';
  }),
};
const BOTON = 'Registrar cobro de la factura #8';

function crearDetalle(cambios: Partial<DetalleFacturaInterna> = {}): DetalleFacturaInterna {
  return {
    numero: 8,
    fecha: '2026-11-01T15:00:00.000Z',
    formaPago: 'contado',
    plazoDias: null,
    fechaVencimiento: null,
    total: 63800,
    saldo: 40000,
    estado: 'pendiente',
    cliente: { id: 4, nombre: 'Tienda La Esquina' },
    pedido: { numero: 15, estado: 'empacado' },
    planCuotas: null,
    lineas: [],
    pagos: [],
    ...cambios,
  };
}

function crearCobro(cambios: Partial<FacturaPorCobrar> = {}): FacturaPorCobrar {
  return {
    numero: 8,
    fecha: '2026-11-01T15:00:00.000Z',
    fechaVencimiento: null,
    total: 63800,
    saldo: 40000,
    cliente: { id: 4, nombre: 'Tienda La Esquina' },
    pedido: { numero: 15 },
    pagosPendientes: 10000,
    disponible: 30000,
    ...cambios,
  };
}

function crearCobroFactura(cambios: Partial<FacturaPorCobrar> = {}): CobroFactura {
  return { ...crearCobro(cambios), totalAbonado: 23800, pagos: [], planCuotas: null };
}

function respuesta(
  medio: 'efectivo' | 'transferencia',
  monto: number,
  factura: Partial<FacturaPorCobrar> = {},
): RespuestaRegistrarPago {
  return {
    pago: {
      id: 70,
      monto,
      medio,
      confirmado: false,
      fecha: '2026-11-19T15:00:00.000Z',
      motivo: null,
    },
    factura: crearCobro(factura),
  };
}

function seccion() {
  return screen.getByRole('region', { name: 'Cobro' });
}

async function abrirFormulario(usuario: ReturnType<typeof userEvent.setup>) {
  await usuario.click(
    await within(await screen.findByRole('region', { name: 'Cobro' })).findByRole('button', {
      name: BOTON,
    }),
  );
  return screen.getByRole('form', { name: BOTON });
}

async function escribirMonto(usuario: ReturnType<typeof userEvent.setup>, valor: string) {
  const campo = screen.getByLabelText('Monto cobrado');
  await usuario.clear(campo);
  await usuario.type(campo, valor);
}

describe('PaginaFactura: registrar cobros', function () {
  beforeEach(function () {
    obtenerSimulado.mockReset();
    obtenerSimulado.mockResolvedValue(crearDetalle());
    cobroSimulado.mockReset();
    cobroSimulado.mockResolvedValue(crearCobroFactura());
    registrarSimulado.mockReset();
  });

  afterEach(function () {
    vi.restoreAllMocks();
  });

  describe('acceso', function () {
    it.each([
      ['el dueño', DUENO],
      ['la encargada', ENCARGADA],
      ['el desarrollador', DESARROLLADOR],
    ])('%s ve el cobro con saldo, pendientes y disponible', async function (_caso, usuario) {
      renderizarComo(usuario, '/facturas/8');

      const cobro = await screen.findByRole('region', { name: 'Cobro' });
      expect(await within(cobro).findByRole('button', { name: BOTON })).toBeInTheDocument();
      const texto = cobro.textContent ?? '';
      expect(texto).toContain(`Saldo${formatearPesos(40000)}`);
      expect(texto).toContain(`Pagos pendientes${formatearPesos(10000)}`);
      expect(texto).toContain(`Disponible para cobrar${formatearPesos(30000)}`);
      expect(cobroSimulado).toHaveBeenCalledWith(8);
      expect(cobro).toHaveClass('print:hidden');
    });

    it.each([
      ['con solo facturas.ver y cobros.ver_todos', SOLO_CONSULTA],
      ['una encargada sin cobros.registrar_todos', ENCARGADA_SIN_COBRO],
    ])('%s no ve la acción ni consulta el cobro', async function (_caso, usuario) {
      renderizarComo(usuario, '/facturas/8');

      expect(await screen.findByRole('heading', { name: 'Factura #8' })).toBeInTheDocument();
      expect(screen.queryByRole('region', { name: 'Cobro' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: BOTON })).not.toBeInTheDocument();
      expect(cobroSimulado).not.toHaveBeenCalled();
    });

    it('el distribuidor no entra al detalle de facturas', async function () {
      const enrutador = renderizarComo(
        { id: 4, nombre: 'Distribuidor', rolPredeterminado: 'distribuidor' },
        '/facturas/8',
      );

      await waitFor(function () {
        expect(enrutador.state.location.pathname).toBe('/sin-permiso');
      });
      expect(cobroSimulado).not.toHaveBeenCalled();
    });

    it('una factura anulada no ofrece cobro ni lo consulta', async function () {
      obtenerSimulado.mockResolvedValue(crearDetalle({ estado: 'anulada' }));
      renderizarComo(ENCARGADA, '/facturas/8');

      expect(await screen.findByRole('note')).toHaveTextContent('Factura anulada');
      expect(screen.queryByRole('region', { name: 'Cobro' })).not.toBeInTheDocument();
      expect(cobroSimulado).not.toHaveBeenCalled();
    });

    it('sin saldo o con los pendientes cubriéndolo explica por qué no se puede cobrar', async function () {
      cobroSimulado.mockResolvedValueOnce(
        crearCobroFactura({ saldo: 0, pagosPendientes: 0, disponible: 0 }),
      );
      renderizarComo(ENCARGADA, '/facturas/8');

      expect(
        await within(await screen.findByRole('region', { name: 'Cobro' })).findByText(
          'La factura no tiene saldo por cobrar.',
        ),
      ).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: BOTON })).not.toBeInTheDocument();
    });

    it('si falla la consulta del cobro muestra el error y Reintentar vuelve a consultar', async function () {
      const usuario = userEvent.setup();
      cobroSimulado.mockRejectedValueOnce(new ErrorApi(500, ['Falló el cobro']));
      renderizarComo(ENCARGADA, '/facturas/8');

      const alerta = await within(await screen.findByRole('region', { name: 'Cobro' })).findByRole(
        'alert',
      );
      expect(alerta).toHaveTextContent('Falló el cobro');
      await usuario.click(within(alerta).getByRole('button', { name: 'Reintentar' }));

      expect(await screen.findByRole('button', { name: BOTON })).toBeInTheDocument();
      expect(cobroSimulado).toHaveBeenCalledTimes(2);
    });
  });

  describe('registro', function () {
    it('explica la consecuencia de cada medio de pago', async function () {
      const usuario = userEvent.setup();
      renderizarComo(ENCARGADA, '/facturas/8');
      const formulario = await abrirFormulario(usuario);

      await usuario.click(within(formulario).getByRole('radio', { name: 'Transferencia' }));
      expect(formulario).toHaveTextContent('La transferencia queda pendiente de confirmación.');

      await usuario.click(within(formulario).getByRole('radio', { name: 'Efectivo' }));
      expect(formulario).toHaveTextContent(
        'El efectivo queda registrado a tu nombre y confirmado. El saldo de la factura baja al registrarlo.',
      );
    });

    it('registra un pago parcial en efectivo, avisa, actualiza el disponible y las consultas del efectivo', async function () {
      const usuario = userEvent.setup();
      const invalidar = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
      const despues = respuesta('efectivo', 12000, { pagosPendientes: 22000, disponible: 18000 });
      registrarSimulado.mockResolvedValue(despues);
      cobroSimulado
        .mockResolvedValueOnce(crearCobroFactura())
        .mockResolvedValue(crearCobroFactura(despues.factura));
      renderizarComo(DUENO, '/facturas/8');
      const formulario = await abrirFormulario(usuario);
      expect(screen.getByLabelText('Monto cobrado')).toHaveValue('30.000');

      await escribirMonto(usuario, '12000');
      await usuario.click(within(formulario).getByRole('radio', { name: 'Efectivo' }));
      await usuario.click(within(formulario).getByRole('button', { name: 'Registrar cobro' }));

      expect(await within(seccion()).findByRole('status')).toHaveTextContent(
        /Cobro de .*12\.000 en efectivo registrado en la factura #8\. Quedó confirmado a tu nombre y el saldo de la factura ya bajó\./,
      );
      expect(registrarSimulado).toHaveBeenCalledTimes(1);
      const [numero, solicitud] = registrarSimulado.mock.calls[0];
      expect(numero).toBe(8);
      expect(solicitud).toMatchObject({ monto: 12000, medio: 'efectivo' });
      expect(solicitud.claveIdempotencia).toMatch(/^[0-9a-f-]{36}$/);
      expect(seccion().textContent).toContain(`Disponible para cobrar${formatearPesos(18000)}`);
      const claves = invalidar.mock.calls.map(function ([filtro]) {
        return filtro?.queryKey;
      });
      expect(claves).not.toContainEqual(['finanzas', 'cuadres', 'efectivo-pendiente']);
      expect(claves).toContainEqual(clavesFinanzas.facturasPorCobrar);
      expect(claves).toContainEqual(['ventas', 'facturas']);
    });

    it('registra el saldo disponible exacto por transferencia y actualiza el cobro y las facturas por cobrar', async function () {
      const usuario = userEvent.setup();
      const invalidar = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
      const despues = respuesta('transferencia', 30000, { pagosPendientes: 40000, disponible: 0 });
      registrarSimulado.mockResolvedValue(despues);
      cobroSimulado
        .mockResolvedValueOnce(crearCobroFactura())
        .mockResolvedValue(crearCobroFactura(despues.factura));
      renderizarComo(ENCARGADA, '/facturas/8');
      const formulario = await abrirFormulario(usuario);

      await usuario.click(within(formulario).getByRole('radio', { name: 'Transferencia' }));
      await usuario.click(within(formulario).getByRole('button', { name: 'Registrar cobro' }));

      expect(await within(seccion()).findByRole('status')).toHaveTextContent(
        'Queda pendiente de confirmación.',
      );
      expect(registrarSimulado.mock.calls[0][1]).toMatchObject({
        monto: 30000,
        medio: 'transferencia',
      });
      expect(
        within(seccion()).getByText(
          'Los pagos pendientes ya cubren el saldo; no se puede registrar otro cobro.',
        ),
      ).toBeInTheDocument();
      expect(
        invalidar.mock.calls.map(function ([filtro]) {
          return filtro?.queryKey;
        }),
      ).toEqual(
        expect.arrayContaining([clavesFinanzas.cobroFactura(8), clavesFinanzas.facturasPorCobrar]),
      );
    });

    it('muestra el disponible de la respuesta sin esperar la recarga del cobro', async function () {
      const usuario = userEvent.setup();
      registrarSimulado.mockResolvedValue(
        respuesta('efectivo', 5000, { pagosPendientes: 15000, disponible: 25000 }),
      );
      cobroSimulado
        .mockResolvedValueOnce(crearCobroFactura())
        .mockReturnValue(new Promise(function () {}));
      renderizarComo(ENCARGADA, '/facturas/8');
      const formulario = await abrirFormulario(usuario);
      await escribirMonto(usuario, '5000');
      await usuario.click(within(formulario).getByRole('radio', { name: 'Efectivo' }));

      await usuario.click(within(formulario).getByRole('button', { name: 'Registrar cobro' }));

      await within(seccion()).findByRole('status');
      expect(seccion().textContent).toContain(`Disponible para cobrar${formatearPesos(25000)}`);
    });

    it('no envía un monto mayor al disponible ni sin medio de pago', async function () {
      const usuario = userEvent.setup();
      renderizarComo(ENCARGADA, '/facturas/8');
      const formulario = await abrirFormulario(usuario);

      await escribirMonto(usuario, '30000,01');
      await usuario.click(within(formulario).getByRole('button', { name: 'Registrar cobro' }));

      expect(formulario).toHaveTextContent(
        /El monto no puede superar lo disponible \(\$\s30\.000\)/,
      );
      expect(formulario).toHaveTextContent('Elige el medio de pago');
      expect(registrarSimulado).not.toHaveBeenCalled();
    });

    it('si el servidor rechaza muestra el error y el reintento usa la misma clave sin duplicar', async function () {
      const usuario = userEvent.setup();
      registrarSimulado
        .mockRejectedValueOnce(new ErrorApi(503, ['No se pudo conectar con el servidor']))
        .mockResolvedValueOnce(respuesta('efectivo', 30000, { disponible: 0 }));
      renderizarComo(ENCARGADA, '/facturas/8');
      const formulario = await abrirFormulario(usuario);
      await usuario.click(within(formulario).getByRole('radio', { name: 'Efectivo' }));

      await usuario.click(within(formulario).getByRole('button', { name: 'Registrar cobro' }));
      expect(await within(formulario).findByRole('alert')).toHaveTextContent(
        'No se pudo conectar con el servidor',
      );
      await usuario.click(within(formulario).getByRole('button', { name: 'Registrar cobro' }));

      expect(await within(seccion()).findByRole('status')).toBeInTheDocument();
      expect(registrarSimulado).toHaveBeenCalledTimes(2);
      expect(registrarSimulado.mock.calls[1][1].claveIdempotencia).toBe(
        registrarSimulado.mock.calls[0][1].claveIdempotencia,
      );
    });

    it('un doble envío mientras registra no duplica el pago', async function () {
      const usuario = userEvent.setup();
      registrarSimulado.mockReturnValue(new Promise(function () {}));
      renderizarComo(ENCARGADA, '/facturas/8');
      const formulario = await abrirFormulario(usuario);
      await usuario.click(within(formulario).getByRole('radio', { name: 'Efectivo' }));

      await usuario.dblClick(within(formulario).getByRole('button', { name: 'Registrar cobro' }));

      expect(registrarSimulado).toHaveBeenCalledTimes(1);
      expect(within(formulario).getByRole('button', { name: 'Registrando…' })).toBeDisabled();
    });

    it('un rechazo del servidor por exceso conserva el formulario con su mensaje', async function () {
      const usuario = userEvent.setup();
      registrarSimulado.mockRejectedValue(
        new ErrorApi(409, ['El pago supera lo que falta por cobrar de la factura ($ 5.000)']),
      );
      renderizarComo(ENCARGADA, '/facturas/8');
      const formulario = await abrirFormulario(usuario);
      await usuario.click(within(formulario).getByRole('radio', { name: 'Transferencia' }));

      await usuario.click(within(formulario).getByRole('button', { name: 'Registrar cobro' }));

      expect(await within(formulario).findByRole('alert')).toHaveTextContent(
        'El pago supera lo que falta por cobrar de la factura',
      );
      expect(within(seccion()).queryByRole('status')).not.toBeInTheDocument();
    });
  });

  describe('motivo del pago', function () {
    const REFERENCIA = {
      numero: 1,
      fecha: '2026-11-15',
      vencimiento: '2026-11-16T04:59:59.999Z',
      monto: 20000,
      saldo: 20000,
      porCobrar: 20000,
    };

    function conReferencia(): CobroFactura {
      return {
        ...crearCobroFactura(),
        planCuotas: {
          periodicidad: 'quincenal',
          numeroCuotas: 2,
          fechaInicio: '2026-11-15',
          cuotas: [],
          referencia: REFERENCIA,
        },
      };
    }

    function campoMotivo() {
      return screen.queryByLabelText('Motivo del pago');
    }

    async function prepararMenor(usuario: ReturnType<typeof userEvent.setup>) {
      const formulario = await abrirFormulario(usuario);
      await escribirMonto(usuario, '12000');
      await usuario.click(within(formulario).getByRole('radio', { name: 'Efectivo' }));
      return formulario;
    }

    function enviar(usuario: ReturnType<typeof userEvent.setup>, formulario: HTMLElement) {
      return usuario.click(within(formulario).getByRole('button', { name: 'Registrar cobro' }));
    }

    it('un monto menor que lo que falta de la cuota exige motivo y no envía sin él', async function () {
      cobroSimulado.mockResolvedValue(conReferencia());
      const usuario = userEvent.setup();
      renderizarComo(ENCARGADA, '/facturas/8');
      const formulario = await prepararMenor(usuario);

      expect(campoMotivo()).toBeRequired();
      await enviar(usuario, formulario);

      expect(
        await within(formulario).findByText(
          'Indica el motivo: el monto es menor que lo que falta por cobrar de la cuota',
        ),
      ).toBeInTheDocument();
      expect(campoMotivo()).toHaveAttribute('aria-invalid', 'true');
      expect(registrarSimulado).not.toHaveBeenCalled();
    });

    it('envía el motivo recortado', async function () {
      cobroSimulado.mockResolvedValue(conReferencia());
      registrarSimulado.mockResolvedValue(respuesta('efectivo', 12000));
      const usuario = userEvent.setup();
      renderizarComo(ENCARGADA, '/facturas/8');
      const formulario = await prepararMenor(usuario);
      await usuario.type(campoMotivo() as HTMLElement, '  Abono acordado ');

      await enviar(usuario, formulario);

      await waitFor(function () {
        expect(registrarSimulado).toHaveBeenCalledTimes(1);
      });
      expect(registrarSimulado.mock.calls[0][1]).toMatchObject({
        monto: 12000,
        medio: 'efectivo',
        motivo: 'Abono acordado',
      });
      expect(registrarSimulado.mock.calls[0][1]).not.toHaveProperty('nota');
    });

    it.each([
      ['el monto cubre lo que falta de la cuota', conReferencia, '20000'],
      ['la factura no tiene plan', crearCobroFactura, '12000'],
    ])('si %s el motivo no aparece ni se envía', async function (_caso, cobro, monto) {
      cobroSimulado.mockResolvedValue(cobro());
      registrarSimulado.mockResolvedValue(respuesta('efectivo', Number(monto)));
      const usuario = userEvent.setup();
      renderizarComo(ENCARGADA, '/facturas/8');
      const formulario = await abrirFormulario(usuario);
      await escribirMonto(usuario, monto);
      await usuario.click(within(formulario).getByRole('radio', { name: 'Efectivo' }));

      expect(campoMotivo()).not.toBeInTheDocument();
      await enviar(usuario, formulario);

      await waitFor(function () {
        expect(registrarSimulado).toHaveBeenCalledTimes(1);
      });
      expect(registrarSimulado.mock.calls[0][1]).not.toHaveProperty('motivo');
    });

    it('limita el motivo a 500 caracteres y rechaza uno más largo sin enviar', async function () {
      cobroSimulado.mockResolvedValue(conReferencia());
      const usuario = userEvent.setup();
      renderizarComo(ENCARGADA, '/facturas/8');
      const formulario = await prepararMenor(usuario);

      expect(campoMotivo()).toHaveAttribute('maxlength', '500');
      fireEvent.change(campoMotivo() as HTMLElement, { target: { value: 'b'.repeat(501) } });
      await enviar(usuario, formulario);

      expect(
        await within(formulario).findByText('El motivo no puede tener más de 500 caracteres'),
      ).toBeInTheDocument();
      expect(registrarSimulado).not.toHaveBeenCalled();
    });

    const MENSAJE_SERVIDOR_MOTIVO =
      'El pago es menor que lo que falta por cobrar de la cuota 1 ($ 20.000); indica el motivo';

    it('si el servidor exige motivo, recarga la referencia, conserva el formulario y reenvía con otra clave', async function () {
      let resolverRecarga: (cobro: CobroFactura) => void = function () {};
      const recarga = new Promise<CobroFactura>(function (resolucion) {
        resolverRecarga = resolucion;
      });
      cobroSimulado
        .mockResolvedValueOnce(crearCobroFactura())
        .mockReturnValueOnce(recarga)
        .mockResolvedValue(conReferencia());
      registrarSimulado
        .mockRejectedValueOnce(new ErrorApi(400, [MENSAJE_SERVIDOR_MOTIVO]))
        .mockResolvedValue(respuesta('efectivo', 12000));
      const usuario = userEvent.setup();
      renderizarComo(ENCARGADA, '/facturas/8');
      const formulario = await abrirFormulario(usuario);
      await escribirMonto(usuario, '12000');
      await usuario.click(within(formulario).getByRole('radio', { name: 'Efectivo' }));
      expect(campoMotivo()).not.toBeInTheDocument();

      await enviar(usuario, formulario);

      expect(await within(formulario).findByRole('alert')).toHaveTextContent(
        MENSAJE_SERVIDOR_MOTIVO,
      );
      expect(
        await within(formulario).findByRole('button', { name: 'Actualizando cobro…' }),
      ).toBeDisabled();
      fireEvent.submit(formulario);
      expect(registrarSimulado).toHaveBeenCalledTimes(1);
      expect(campoMotivo()).not.toBeInTheDocument();

      await act(async function () {
        resolverRecarga(conReferencia());
        await recarga;
      });

      expect(await within(formulario).findByLabelText('Motivo del pago')).toBeRequired();
      expect(within(formulario).getByRole('button', { name: 'Registrar cobro' })).toBeEnabled();
      expect(cobroSimulado).toHaveBeenCalledTimes(2);
      expect(screen.getByLabelText('Monto cobrado')).toHaveValue('12000');
      expect(within(formulario).getByRole('radio', { name: 'Efectivo' })).toBeChecked();
      await usuario.type(campoMotivo() as HTMLElement, 'Abono acordado');
      await enviar(usuario, formulario);

      await waitFor(function () {
        expect(registrarSimulado).toHaveBeenCalledTimes(2);
      });
      const [primera, segunda] = registrarSimulado.mock.calls.map(function (llamada) {
        return llamada[1];
      });
      expect(primera).not.toHaveProperty('motivo');
      expect(segunda).toMatchObject({ monto: 12000, medio: 'efectivo', motivo: 'Abono acordado' });
      expect(segunda.claveIdempotencia).not.toBe(primera.claveIdempotencia);
    });

    it('si falla la actualización del cobro conserva el formulario, bloquea el envío y permite reintentar', async function () {
      cobroSimulado
        .mockResolvedValueOnce(crearCobroFactura())
        .mockRejectedValueOnce(new ErrorApi(503, ['No se pudo conectar con el servidor']))
        .mockResolvedValue(conReferencia());
      registrarSimulado
        .mockRejectedValueOnce(new ErrorApi(400, [MENSAJE_SERVIDOR_MOTIVO]))
        .mockResolvedValue(respuesta('efectivo', 12000));
      const usuario = userEvent.setup();
      renderizarComo(ENCARGADA, '/facturas/8');
      const formulario = await abrirFormulario(usuario);
      await escribirMonto(usuario, '12000');
      await usuario.click(within(formulario).getByRole('radio', { name: 'Efectivo' }));

      await enviar(usuario, formulario);

      const aviso = await within(formulario).findByText(
        'No se pudo actualizar el cobro de la factura. Actualízalo para ver lo que falta de la cuota y continuar con el pago.',
      );
      expect(within(formulario).getByText(MENSAJE_SERVIDOR_MOTIVO)).toBeInTheDocument();
      expect(within(formulario).getByRole('button', { name: 'Registrar cobro' })).toBeDisabled();
      fireEvent.submit(formulario);
      expect(registrarSimulado).toHaveBeenCalledTimes(1);
      expect(campoMotivo()).not.toBeInTheDocument();
      expect(screen.getByLabelText('Monto cobrado')).toHaveValue('12000');
      expect(within(formulario).getByRole('radio', { name: 'Efectivo' })).toBeChecked();

      await usuario.click(within(formulario).getByRole('button', { name: 'Actualizar cobro' }));

      expect(await within(formulario).findByLabelText('Motivo del pago')).toBeRequired();
      expect(aviso).not.toBeInTheDocument();
      expect(cobroSimulado).toHaveBeenCalledTimes(3);
      expect(within(formulario).getByRole('button', { name: 'Registrar cobro' })).toBeEnabled();
      await usuario.type(campoMotivo() as HTMLElement, 'Abono acordado');
      await enviar(usuario, formulario);

      await waitFor(function () {
        expect(registrarSimulado).toHaveBeenCalledTimes(2);
      });
      expect(registrarSimulado.mock.calls[1][1]).toMatchObject({
        monto: 12000,
        medio: 'efectivo',
        motivo: 'Abono acordado',
      });
    });

    it('otro error 400 se muestra sin recargar la referencia ni pedir motivo', async function () {
      registrarSimulado.mockRejectedValueOnce(
        new ErrorApi(400, ['El monto debe ser un número con máximo 2 decimales']),
      );
      const usuario = userEvent.setup();
      renderizarComo(ENCARGADA, '/facturas/8');
      const formulario = await abrirFormulario(usuario);
      await escribirMonto(usuario, '12000');
      await usuario.click(within(formulario).getByRole('radio', { name: 'Efectivo' }));

      await enviar(usuario, formulario);

      expect(await within(formulario).findByRole('alert')).toHaveTextContent(
        'El monto debe ser un número con máximo 2 decimales',
      );
      expect(cobroSimulado).toHaveBeenCalledTimes(1);
      expect(campoMotivo()).not.toBeInTheDocument();
      expect(screen.getByLabelText('Monto cobrado')).toHaveValue('12000');
    });

    it('un reintento con el mismo motivo conserva la clave y cambiar el motivo la renueva', async function () {
      cobroSimulado.mockResolvedValue(conReferencia());
      registrarSimulado
        .mockRejectedValueOnce(new ErrorApi(500, ['Error del servidor']))
        .mockRejectedValueOnce(new ErrorApi(500, ['Error del servidor']))
        .mockResolvedValue(respuesta('efectivo', 12000));
      const usuario = userEvent.setup();
      renderizarComo(ENCARGADA, '/facturas/8');
      const formulario = await prepararMenor(usuario);
      await usuario.type(campoMotivo() as HTMLElement, 'Abono acordado');

      await enviar(usuario, formulario);
      await within(formulario).findByRole('alert');
      expect(campoMotivo()).toHaveValue('Abono acordado');
      await enviar(usuario, formulario);
      await waitFor(function () {
        expect(registrarSimulado).toHaveBeenCalledTimes(2);
      });
      await usuario.clear(campoMotivo() as HTMLElement);
      await usuario.type(campoMotivo() as HTMLElement, 'Otro motivo');
      await enviar(usuario, formulario);

      await waitFor(function () {
        expect(registrarSimulado).toHaveBeenCalledTimes(3);
      });
      const [primera, segunda, tercera] = registrarSimulado.mock.calls.map(function (llamada) {
        return llamada[1];
      });
      expect(segunda).toEqual(primera);
      expect(tercera.motivo).toBe('Otro motivo');
      expect(tercera.claveIdempotencia).not.toBe(primera.claveIdempotencia);
    });
  });
});
