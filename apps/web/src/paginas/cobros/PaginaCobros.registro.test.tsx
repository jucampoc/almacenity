import type {
  FacturaPorCobrar,
  PaginaFacturasPorCobrar,
  RespuestaRegistrarPago,
  SolicitudRegistrarPago,
} from '@almacenity/tipos';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ErrorApi } from '../../api/cliente';
import {
  listarEfectivoEnRevision,
  listarFacturasPorCobrar,
  listarTransferenciasEnRevision,
  registrarPago,
} from '../../api/finanzas';
import { renderizarComo } from '../../pruebas/catalogo';

vi.mock('../../api/finanzas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/finanzas')>();
  return {
    ...original,
    listarFacturasPorCobrar: vi.fn(),
    registrarPago: vi.fn(),
    listarTransferenciasEnRevision: vi.fn(),
    listarEfectivoEnRevision: vi.fn(),
  };
});

const listarSimulado = vi.mocked(listarFacturasPorCobrar);
const registrarSimulado = vi.mocked(registrarPago);
const DISTRIBUIDOR = { id: 4, nombre: 'Distribuidor de prueba', rol: 'distribuidor' as const };
const PATRON_UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function crearFactura(cambios: Partial<FacturaPorCobrar> = {}): FacturaPorCobrar {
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
    ...cambios,
  };
}

function crearPagina(facturas: FacturaPorCobrar[]): PaginaFacturasPorCobrar {
  return { facturas, total: facturas.length, pagina: 1, porPagina: 20, totalPaginas: 1 };
}

function respuesta(solicitud: SolicitudRegistrarPago): RespuestaRegistrarPago {
  return {
    pago: {
      id: 90,
      monto: solicitud.monto,
      medio: solicitud.medio,
      confirmado: false,
      fecha: '2026-11-18T16:00:00.000Z',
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

function formulario(numero = 31) {
  return within(tarjeta(numero)).getByRole('form', {
    name: `Registrar cobro de la factura #${numero}`,
  });
}

function campoMonto(numero = 31) {
  return within(formulario(numero)).getByLabelText('Monto cobrado');
}

function solicitudes(): SolicitudRegistrarPago[] {
  return registrarSimulado.mock.calls.map(function ([, solicitud]) {
    return solicitud;
  });
}

async function abrir(facturas = [crearFactura()]) {
  const usuario = userEvent.setup();
  listarSimulado.mockResolvedValue(crearPagina(facturas));
  renderizarComo(DISTRIBUIDOR, '/cobros');
  await screen.findByRole('listitem', { name: `Factura #${facturas[0].numero}` });
  return usuario;
}

async function abrirFormulario(usuario: ReturnType<typeof userEvent.setup>, numero = 31) {
  await usuario.click(
    within(tarjeta(numero)).getByRole('button', {
      name: `Registrar cobro de la factura #${numero}`,
    }),
  );
}

async function completar(
  usuario: ReturnType<typeof userEvent.setup>,
  monto: string | null,
  medio: 'Efectivo' | 'Transferencia' | null,
) {
  if (monto !== null) {
    await usuario.clear(campoMonto());
    if (monto !== '') {
      await usuario.type(campoMonto(), monto);
    }
  }
  if (medio !== null) {
    await usuario.click(within(formulario()).getByRole('radio', { name: medio }));
  }
}

async function enviar(usuario: ReturnType<typeof userEvent.setup>) {
  await usuario.click(within(formulario()).getByRole('button', { name: 'Registrar cobro' }));
}

describe('PaginaCobros: registro de cobros', function () {
  beforeEach(function () {
    vi.mocked(listarTransferenciasEnRevision).mockReset();
    vi.mocked(listarTransferenciasEnRevision).mockResolvedValue({ pagos: [] });
    vi.mocked(listarEfectivoEnRevision).mockReset();
    vi.mocked(listarEfectivoEnRevision).mockResolvedValue({ pagos: [] });
    listarSimulado.mockReset();
    registrarSimulado.mockReset();
    registrarSimulado.mockImplementation(function (_numero, solicitud) {
      return Promise.resolve(respuesta(solicitud));
    });
  });

  describe('acción', function () {
    it('solo aparece en facturas con disponible mayor que 0, con área táctil de 48 px', async function () {
      await abrir([
        crearFactura({ numero: 31 }),
        crearFactura({ numero: 32, pagosPendientes: 80000, disponible: 0 }),
      ]);

      const accion = within(tarjeta(31)).getByRole('button', {
        name: 'Registrar cobro de la factura #31',
      });
      expect(accion).toHaveTextContent('Registrar cobro');
      expect(accion.className).toContain('min-h-12');
      expect(within(tarjeta(32)).queryByRole('button')).not.toBeInTheDocument();
      expect(within(tarjeta(32)).queryByRole('form')).not.toBeInTheDocument();
    });

    it('abre el formulario con el disponible como monto y sin medio elegido; Cancelar lo cierra sin enviar', async function () {
      const usuario = await abrir();

      await abrirFormulario(usuario);

      expect(campoMonto()).toHaveValue('54.999,5');
      expect(within(formulario()).getByRole('radio', { name: 'Efectivo' })).not.toBeChecked();
      expect(within(formulario()).getByRole('radio', { name: 'Transferencia' })).not.toBeChecked();

      await usuario.click(within(formulario()).getByRole('button', { name: 'Cancelar' }));

      expect(within(tarjeta()).queryByRole('form')).not.toBeInTheDocument();
      expect(registrarSimulado).not.toHaveBeenCalled();
    });
  });

  describe('límites de monto', function () {
    it.each([
      ['el disponible exacto', null, 54999.5],
      ['un cobro parcial', '20.000', 20000],
      ['un monto con dos decimales', '1.234,56', 1234.56],
      ['un monto sin separador de miles', '30000', 30000],
      ['un centavo', '0,01', 0.01],
    ])('acepta %s', async function (_caso, monto, esperado) {
      const usuario = await abrir();
      await abrirFormulario(usuario);

      await completar(usuario, monto, 'Efectivo');
      await enviar(usuario);

      await waitFor(function () {
        expect(registrarSimulado).toHaveBeenCalledTimes(1);
      });
      expect(registrarSimulado.mock.calls[0][0]).toBe(31);
      expect(solicitudes()[0]).toEqual({
        monto: esperado,
        medio: 'efectivo',
        claveIdempotencia: expect.stringMatching(PATRON_UUID_V4) as string,
      });
    });

    it.each([
      [
        'más que el disponible',
        '54.999,51',
        'El monto no puede superar lo disponible ($ 54.999,5)',
      ],
      [
        'mucho más que el disponible',
        '100.000',
        'El monto no puede superar lo disponible ($ 54.999,5)',
      ],
      ['cero', '0', 'El monto debe ser mayor que 0'],
      ['cero con decimales', '0,00', 'El monto debe ser mayor que 0'],
      ['tres decimales', '10,555', 'Escribe un monto válido, con máximo 2 decimales'],
      ['texto', 'abc', 'Escribe un monto válido, con máximo 2 decimales'],
      ['negativo', '-500', 'Escribe un monto válido, con máximo 2 decimales'],
      ['vacío', '', 'Escribe un monto válido, con máximo 2 decimales'],
    ])('rechaza %s sin enviar', async function (_caso, monto, mensaje) {
      const usuario = await abrir();
      await abrirFormulario(usuario);

      await completar(usuario, monto, 'Efectivo');
      await enviar(usuario);

      expect(campoMonto()).toHaveAttribute('aria-invalid', 'true');
      const idDescripcion = campoMonto().getAttribute('aria-describedby') ?? '';
      expect(normalizar(document.getElementById(idDescripcion)?.textContent ?? null)).toBe(
        normalizar(mensaje),
      );
      expect(registrarSimulado).not.toHaveBeenCalled();
    });

    it('corregir el monto quita el error', async function () {
      const usuario = await abrir();
      await abrirFormulario(usuario);
      await completar(usuario, '100.000', 'Efectivo');
      await enviar(usuario);
      expect(campoMonto()).toHaveAttribute('aria-invalid', 'true');

      await completar(usuario, '100', null);

      expect(campoMonto()).not.toHaveAttribute('aria-invalid');
    });
  });

  describe('medios de pago', function () {
    it.each([
      ['Efectivo', 'efectivo'],
      ['Transferencia', 'transferencia'],
    ] as const)('envía %s como %s', async function (etiqueta, medio) {
      const usuario = await abrir();
      await abrirFormulario(usuario);

      await completar(usuario, '10.000', etiqueta);
      await enviar(usuario);

      await waitFor(function () {
        expect(solicitudes()).toHaveLength(1);
      });
      expect(solicitudes()[0]).toMatchObject({ monto: 10000, medio });
    });

    it('exige elegir el medio de pago', async function () {
      const usuario = await abrir();
      await abrirFormulario(usuario);

      await enviar(usuario);

      expect(within(formulario()).getByText('Elige el medio de pago')).toBeInTheDocument();
      expect(
        within(formulario()).getByRole('group', { name: 'Medio de pago' }),
      ).toHaveAccessibleDescription('Elige el medio de pago');
      expect(registrarSimulado).not.toHaveBeenCalled();

      await completar(usuario, null, 'Transferencia');

      expect(within(formulario()).queryByText('Elige el medio de pago')).not.toBeInTheDocument();
    });
  });

  describe('errores y reintento', function () {
    it('muestra el mensaje de la api, conserva los campos y reintenta con la misma clave', async function () {
      const usuario = await abrir();
      registrarSimulado
        .mockRejectedValueOnce(new ErrorApi(500, ['Error del servidor']))
        .mockRejectedValueOnce(new ErrorApi(503, ['No se pudo conectar con el servidor']));
      await abrirFormulario(usuario);
      await completar(usuario, '20.000', 'Transferencia');

      await enviar(usuario);

      expect(await within(formulario()).findByRole('alert')).toHaveTextContent(
        'Error del servidor',
      );
      expect(campoMonto()).toHaveValue('20.000');
      expect(within(formulario()).getByRole('radio', { name: 'Transferencia' })).toBeChecked();

      await enviar(usuario);
      expect(await within(formulario()).findByRole('alert')).toHaveTextContent(
        'No se pudo conectar con el servidor',
      );
      await enviar(usuario);

      await waitFor(function () {
        expect(within(tarjeta()).queryByRole('form')).not.toBeInTheDocument();
      });
      const claves = solicitudes().map(function (solicitud) {
        return solicitud.claveIdempotencia;
      });
      expect(claves).toHaveLength(3);
      expect(new Set(claves).size).toBe(1);
      expect(claves[0]).toMatch(PATRON_UUID_V4);
    });

    it('durante el envío el monto no se puede editar y, si falla, el reintento conserva monto, medio y clave', async function () {
      const usuario = await abrir();
      let rechazar: (error: unknown) => void = function () {};
      registrarSimulado.mockReturnValueOnce(
        new Promise<RespuestaRegistrarPago>(function (_resolver, rechazo) {
          rechazar = rechazo;
        }),
      );
      await abrirFormulario(usuario);
      await completar(usuario, '20.000', 'Transferencia');

      await enviar(usuario);

      expect(campoMonto()).toBeDisabled();
      await usuario.type(campoMonto(), '5');
      expect(campoMonto()).toHaveValue('20.000');
      expect(within(formulario()).getByRole('radio', { name: 'Transferencia' })).toBeDisabled();

      rechazar(new ErrorApi(500, ['Error del servidor']));

      expect(await within(formulario()).findByRole('alert')).toHaveTextContent(
        'Error del servidor',
      );
      expect(campoMonto()).toBeEnabled();
      expect(campoMonto()).toHaveValue('20.000');
      expect(within(formulario()).getByRole('radio', { name: 'Transferencia' })).toBeChecked();

      await enviar(usuario);

      await waitFor(function () {
        expect(solicitudes()).toHaveLength(2);
      });
      expect(solicitudes()[1]).toEqual(solicitudes()[0]);
      expect(solicitudes()[0]).toEqual({
        monto: 20000,
        medio: 'transferencia',
        claveIdempotencia: expect.stringMatching(PATRON_UUID_V4) as string,
      });
    });

    it('muestra el 409 de la api y conserva el formulario abierto', async function () {
      const usuario = await abrir();
      registrarSimulado.mockRejectedValueOnce(
        new ErrorApi(409, ['El pago supera lo que falta por cobrar de la factura ($ 500)']),
      );
      await abrirFormulario(usuario);
      await completar(usuario, '1.000', 'Efectivo');

      await enviar(usuario);

      expect(await within(formulario()).findByRole('alert')).toHaveTextContent(
        'El pago supera lo que falta por cobrar de la factura ($ 500)',
      );
      expect(campoMonto()).toHaveValue('1.000');
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });

    it.each([
      ['el monto', '25.000', 'Transferencia'],
      ['el medio', '20.000', 'Efectivo'],
    ] as const)(
      'si cambia %s después de un error usa una clave nueva',
      async function (_caso, monto, medio) {
        const usuario = await abrir();
        registrarSimulado.mockRejectedValueOnce(new ErrorApi(500, ['Error del servidor']));
        await abrirFormulario(usuario);
        await completar(usuario, '20.000', 'Transferencia');
        await enviar(usuario);
        await within(formulario()).findByRole('alert');

        await completar(usuario, monto, medio);
        await enviar(usuario);

        await waitFor(function () {
          expect(solicitudes()).toHaveLength(2);
        });
        expect(solicitudes()[1].claveIdempotencia).not.toBe(solicitudes()[0].claveIdempotencia);
        expect(solicitudes()[1].claveIdempotencia).toMatch(PATRON_UUID_V4);
      },
    );

    it('volver a los mismos datos tras cambiar el texto del monto conserva la clave', async function () {
      const usuario = await abrir();
      registrarSimulado.mockRejectedValueOnce(new ErrorApi(500, ['Error del servidor']));
      await abrirFormulario(usuario);
      await completar(usuario, '20.000', 'Efectivo');
      await enviar(usuario);
      await within(formulario()).findByRole('alert');

      await completar(usuario, '20000,00', null);
      await enviar(usuario);

      await waitFor(function () {
        expect(solicitudes()).toHaveLength(2);
      });
      expect(solicitudes()[1].claveIdempotencia).toBe(solicitudes()[0].claveIdempotencia);
    });
  });

  describe('éxito y envíos duplicados', function () {
    it('cierra el formulario, anuncia el cobro y actualiza la lista', async function () {
      const usuario = await abrir();
      await abrirFormulario(usuario);
      listarSimulado.mockResolvedValue(
        crearPagina([crearFactura({ pagosPendientes: 80000, disponible: 0 })]),
      );
      await completar(usuario, null, 'Efectivo');

      await enviar(usuario);

      expect(await screen.findByRole('status')).toHaveTextContent(
        'Cobro de $ 54.999,5 en efectivo registrado en la factura #31. Queda pendiente de confirmación.',
      );
      expect(within(tarjeta()).queryByRole('form')).not.toBeInTheDocument();
      await waitFor(function () {
        expect(listarSimulado).toHaveBeenCalledTimes(2);
      });
      await waitFor(function () {
        expect(within(tarjeta()).queryByRole('button')).not.toBeInTheDocument();
      });
      expect(registrarSimulado).toHaveBeenCalledTimes(1);
    });

    it('mientras procesa bloquea el envío y no duplica con doble clic ni Enter', async function () {
      const usuario = await abrir();
      const espera = pendiente<RespuestaRegistrarPago>();
      registrarSimulado.mockReturnValueOnce(espera.promesa);
      await abrirFormulario(usuario);
      await completar(usuario, '10.000', 'Transferencia');
      const boton = within(formulario()).getByRole('button', { name: 'Registrar cobro' });

      await usuario.dblClick(boton);
      fireEvent.submit(formulario());

      expect(within(formulario()).getByRole('button', { name: 'Registrando…' })).toBeDisabled();
      expect(within(formulario()).getByRole('button', { name: 'Cancelar' })).toBeDisabled();
      expect(within(formulario()).getByRole('radio', { name: 'Efectivo' })).toBeDisabled();
      expect(registrarSimulado).toHaveBeenCalledTimes(1);

      espera.resolver(respuesta({ monto: 10000, medio: 'transferencia', claveIdempotencia: 'x' }));

      expect(await screen.findByRole('status')).toBeInTheDocument();
      expect(registrarSimulado).toHaveBeenCalledTimes(1);
    });

    it('dos envíos en el mismo instante generan una sola solicitud', async function () {
      const usuario = await abrir();
      const espera = pendiente<RespuestaRegistrarPago>();
      registrarSimulado.mockReturnValueOnce(espera.promesa);
      await abrirFormulario(usuario);
      await completar(usuario, '10.000', 'Efectivo');

      fireEvent.submit(formulario());
      fireEvent.submit(formulario());

      await waitFor(function () {
        expect(registrarSimulado).toHaveBeenCalled();
      });
      await new Promise(function (resolver) {
        setTimeout(resolver, 20);
      });
      expect(registrarSimulado).toHaveBeenCalledTimes(1);
      espera.resolver(respuesta({ monto: 10000, medio: 'efectivo', claveIdempotencia: 'x' }));
      await screen.findByRole('status');
    });

    it('un cobro nuevo después de un éxito usa una clave distinta', async function () {
      const usuario = await abrir();
      await abrirFormulario(usuario);
      await completar(usuario, '10.000', 'Efectivo');
      await enviar(usuario);
      await screen.findByRole('status');

      await abrirFormulario(usuario);
      await completar(usuario, '10.000', 'Efectivo');
      await enviar(usuario);

      await waitFor(function () {
        expect(solicitudes()).toHaveLength(2);
      });
      expect(solicitudes()[1].claveIdempotencia).not.toBe(solicitudes()[0].claveIdempotencia);
    });
  });
});
