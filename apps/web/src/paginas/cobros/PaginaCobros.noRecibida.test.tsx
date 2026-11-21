import type {
  AccionExcepcionPago,
  DetalleExcepcionPago,
  PaginaExcepcionesPago,
  SolicitudAccionExcepcionPago,
  UsuarioSesion,
} from '@almacenity/tipos';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ErrorApi } from '../../api/cliente';
import {
  ejecutarAccionExcepcionPago,
  listarExcepcionesPago,
  obtenerExcepcionPago,
} from '../../api/finanzas';
import { renderizarComo } from '../../pruebas/catalogo';
import { valorCampoFechaHora } from './fechaHecho';

vi.mock('../../api/finanzas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/finanzas')>();
  return {
    ...original,
    listarExcepcionesPago: vi.fn(),
    obtenerExcepcionPago: vi.fn(),
    ejecutarAccionExcepcionPago: vi.fn(),
  };
});

const listarSimulado = vi.mocked(listarExcepcionesPago);
const detalleSimulado = vi.mocked(obtenerExcepcionPago);
const accionSimulada = vi.mocked(ejecutarAccionExcepcionPago);

const ENCARGADA: UsuarioSesion = { id: 2, nombre: 'Laura', rol: 'encargada' };
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const ABIERTA_EN = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
const BOTON = 'Marcar como no recibida la excepción #7';

function crearDetalle(
  acciones: AccionExcepcionPago[] = ['verificar_recepcion', 'marcar_no_recibida'],
  cambios: Partial<DetalleExcepcionPago> = {},
): DetalleExcepcionPago {
  return {
    id: 7,
    version: 3,
    estado: 'abierta',
    custodia: 'sin_verificar',
    custodio: null,
    resultado: null,
    abiertaEn: ABIERTA_EN,
    abiertaPor: { id: 1, nombre: 'Mario Ruiz' },
    cargaInicial: false,
    cerradaEn: null,
    cerradaPor: null,
    pago: {
      id: 70,
      monto: 20000,
      medio: 'transferencia',
      fecha: ABIERTA_EN,
      recibidoPor: { id: 2, nombre: 'Laura Gómez' },
      estado: 'pendiente',
    },
    factura: { numero: 31 },
    pedido: { numero: 57 },
    cliente: { nombre: 'Tienda La Esquina' },
    accionesDisponibles: acciones,
    eventos: [
      {
        id: 1,
        tipo: 'abierta',
        registradoPor: { id: 1, nombre: 'Mario Ruiz' },
        entregadoPor: null,
        recibidoPor: null,
        custodiaResultante: 'sin_verificar',
        custodioResultante: null,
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

const CERRADA = crearDetalle([], {
  version: 4,
  estado: 'cerrada',
  resultado: 'no_recibida',
  cerradaPor: { id: 2, nombre: 'Laura Gómez' },
  eventos: [
    ...crearDetalle().eventos,
    {
      id: 2,
      tipo: 'no_recibida',
      registradoPor: { id: 2, nombre: 'Laura Gómez' },
      entregadoPor: null,
      recibidoPor: null,
      custodiaResultante: null,
      custodioResultante: null,
      nota: 'El banco no muestra el ingreso',
      referencia: null,
      fechaHecho: ABIERTA_EN,
      registradoEn: ABIERTA_EN,
    },
  ],
});

function pagina(): PaginaExcepcionesPago {
  return { excepciones: [crearDetalle()], total: 1, pagina: 1, porPagina: 10, totalPaginas: 1 };
}

function panel() {
  return screen.getByRole('region', { name: 'Detalle de la excepción #7' });
}

function formulario() {
  return screen.getByRole('form', { name: BOTON });
}

function enviada(indice = 0): SolicitudAccionExcepcionPago {
  return accionSimulada.mock.calls[indice][1];
}

async function abrirDetalle() {
  const usuario = userEvent.setup();
  renderizarComo(ENCARGADA, '/cobros/excepciones');
  await usuario.click(
    await screen.findByRole('button', { name: 'Ver detalle de la excepción #7' }),
  );
  await within(panel()).findByRole('list', { name: 'Historial de la excepción #7' });
  return usuario;
}

async function llegarAConfirmacion(usuario: ReturnType<typeof userEvent.setup>, nota = 'No llegó') {
  await usuario.click(within(panel()).getByRole('button', { name: BOTON }));
  await usuario.type(within(formulario()).getByLabelText('Nota'), nota);
  await usuario.click(within(formulario()).getByRole('button', { name: 'Continuar' }));
  return within(formulario()).getByRole('alertdialog');
}

describe('PaginaCobros: marcar una excepción como no recibida', function () {
  beforeEach(function () {
    listarSimulado.mockReset();
    listarSimulado.mockResolvedValue(pagina());
    detalleSimulado.mockReset();
    detalleSimulado.mockResolvedValue(crearDetalle());
    accionSimulada.mockReset();
    accionSimulada.mockResolvedValue(CERRADA);
  });

  describe('disponibilidad', function () {
    it('aparece cuando la api la ofrece', async function () {
      await abrirDetalle();

      expect(within(panel()).getByRole('button', { name: BOTON })).toHaveTextContent(
        'Marcar como no recibida',
      );
    });

    it.each([
      ['otras acciones', crearDetalle(['verificar_recepcion'])],
      ['una excepción cerrada', CERRADA],
      [
        'efectivo con sus propias acciones',
        crearDetalle(['entregar_a_bodega', 'devolver_al_cliente']),
      ],
    ])('no aparece con %s', async function (_caso, detalle) {
      detalleSimulado.mockResolvedValue(detalle);
      await abrirDetalle();

      expect(within(panel()).queryByRole('button', { name: BOTON })).not.toBeInTheDocument();
      expect(within(panel()).queryByRole('button')).not.toBeInTheDocument();
    });
  });

  describe('formulario y confirmación', function () {
    it('pide solo nota y fecha del hecho, con la fecha actual por defecto, y sin datos de custodia', async function () {
      const usuario = await abrirDetalle();

      await usuario.click(within(panel()).getByRole('button', { name: BOTON }));

      const campos = within(formulario());
      expect(campos.getByLabelText('Nota')).toHaveValue('');
      expect(campos.getByLabelText('Fecha y hora del hecho')).toHaveValue(
        valorCampoFechaHora(new Date()),
      );
      expect(campos.queryByRole('combobox')).not.toBeInTheDocument();
      expect(campos.queryByRole('radio')).not.toBeInTheDocument();
      expect(campos.queryByText(/custodia/i)).not.toBeInTheDocument();
    });

    it('sin nota no avanza y lo indica en el campo', async function () {
      const usuario = await abrirDetalle();
      await usuario.click(within(panel()).getByRole('button', { name: BOTON }));
      await usuario.type(within(formulario()).getByLabelText('Nota'), '   ');

      await usuario.click(within(formulario()).getByRole('button', { name: 'Continuar' }));

      const nota = within(formulario()).getByLabelText('Nota');
      expect(nota).toHaveAttribute('aria-invalid', 'true');
      expect(formulario()).toHaveTextContent('Escribe una nota que explique la revisión');
      expect(within(formulario()).queryByRole('alertdialog')).not.toBeInTheDocument();
      expect(accionSimulada).not.toHaveBeenCalled();
    });

    it.each([
      ['vacía', '', 'Indica la fecha y hora del hecho'],
      [
        'futura',
        valorCampoFechaHora(new Date(Date.now() + 24 * 60 * 60 * 1000)),
        'La fecha del hecho no puede ser futura',
      ],
      [
        'anterior a la anulación',
        valorCampoFechaHora(new Date(Date.parse(ABIERTA_EN) - 24 * 60 * 60 * 1000)),
        'La fecha del hecho no puede ser anterior a la anulación',
      ],
    ])('rechaza una fecha %s', async function (_caso, valor, mensaje) {
      const usuario = await abrirDetalle();
      await usuario.click(within(panel()).getByRole('button', { name: BOTON }));
      await usuario.type(within(formulario()).getByLabelText('Nota'), 'Revisado');
      fireEvent.change(within(formulario()).getByLabelText('Fecha y hora del hecho'), {
        target: { value: valor },
      });

      await usuario.click(within(formulario()).getByRole('button', { name: 'Continuar' }));

      expect(within(formulario()).getByLabelText('Fecha y hora del hecho')).toHaveAttribute(
        'aria-invalid',
        'true',
      );
      expect(formulario()).toHaveTextContent(mensaje);
      expect(accionSimulada).not.toHaveBeenCalled();
    });

    it('confirma con el monto y la factura, bloquea los campos y permite volver sin enviar', async function () {
      const usuario = await abrirDetalle();

      const dialogo = await llegarAConfirmacion(usuario);

      expect(dialogo).toHaveAccessibleName(
        /^¿Marcar como no recibida la transferencia de .+20\.000 de la factura #31\?$/,
      );
      expect(dialogo).toHaveAccessibleDescription(
        'La excepción quedará cerrada sin reembolso. No se puede deshacer.',
      );
      expect(within(formulario()).getByLabelText('Nota')).toBeDisabled();
      await usuario.click(within(dialogo).getByRole('button', { name: 'Volver' }));

      expect(within(formulario()).queryByRole('alertdialog')).not.toBeInTheDocument();
      expect(within(formulario()).getByLabelText('Nota')).toBeEnabled();
      expect(accionSimulada).not.toHaveBeenCalled();
    });

    it('Cancelar cierra el formulario sin enviar', async function () {
      const usuario = await abrirDetalle();
      await usuario.click(within(panel()).getByRole('button', { name: BOTON }));

      await usuario.click(within(formulario()).getByRole('button', { name: 'Cancelar' }));

      expect(screen.queryByRole('form', { name: BOTON })).not.toBeInTheDocument();
      expect(within(panel()).getByRole('button', { name: BOTON })).toBeInTheDocument();
      expect(accionSimulada).not.toHaveBeenCalled();
    });
  });

  describe('envío', function () {
    it('envía solo la acción, la nota, la fecha, la versión actual y una clave UUID v4', async function () {
      const usuario = await abrirDetalle();
      await usuario.click(within(panel()).getByRole('button', { name: BOTON }));
      await usuario.type(
        within(formulario()).getByLabelText('Nota'),
        '  El banco no muestra el ingreso  ',
      );
      const hecho = valorCampoFechaHora(new Date(Date.parse(ABIERTA_EN) + 30 * 60 * 1000));
      fireEvent.change(within(formulario()).getByLabelText('Fecha y hora del hecho'), {
        target: { value: hecho },
      });
      await usuario.click(within(formulario()).getByRole('button', { name: 'Continuar' }));

      await usuario.click(
        within(formulario()).getByRole('button', { name: 'Sí, marcar como no recibida' }),
      );

      await waitFor(function () {
        expect(accionSimulada).toHaveBeenCalledTimes(1);
      });
      expect(accionSimulada.mock.calls[0][0]).toBe(7);
      const solicitud = enviada();
      expect(Object.keys(solicitud).sort()).toEqual([
        'accion',
        'claveIdempotencia',
        'fechaHecho',
        'nota',
        'versionEsperada',
      ]);
      expect(solicitud).toMatchObject({
        accion: 'marcar_no_recibida',
        nota: 'El banco no muestra el ingreso',
        fechaHecho: new Date(`${hecho}:00-05:00`).toISOString(),
        versionEsperada: 3,
      });
      expect(solicitud.claveIdempotencia).toMatch(UUID_V4);
    });

    it('con la fecha por defecto envía el instante actual, nunca anterior a la apertura', async function () {
      const ahora = new Date(Math.floor(Date.now() / 60_000) * 60_000 + 20_000);
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(ahora);
      try {
        const usuario = await abrirDetalle();
        const antes = Date.now();
        await llegarAConfirmacion(usuario);

        await usuario.click(
          within(formulario()).getByRole('button', { name: 'Sí, marcar como no recibida' }),
        );

        await waitFor(function () {
          expect(accionSimulada).toHaveBeenCalledTimes(1);
        });
        const instante = Date.parse(enviada().fechaHecho);
        expect(instante).toBe(ahora.getTime());
        expect(instante).toBeGreaterThanOrEqual(antes);
        expect(instante).toBeLessThanOrEqual(Date.now());
      } finally {
        vi.useRealTimers();
      }
    });

    it('un doble clic no envía dos veces', async function () {
      accionSimulada.mockReturnValue(new Promise(function () {}));
      const usuario = await abrirDetalle();
      await llegarAConfirmacion(usuario);

      await usuario.dblClick(
        within(formulario()).getByRole('button', { name: 'Sí, marcar como no recibida' }),
      );

      expect(accionSimulada).toHaveBeenCalledTimes(1);
      expect(within(formulario()).getByRole('button', { name: 'Registrando…' })).toBeDisabled();
    });
  });

  it('dos clics en el mismo ciclo, antes de que se deshabilite el botón, envían una sola vez', async function () {
    accionSimulada.mockReturnValue(new Promise(function () {}));
    const usuario = await abrirDetalle();
    await llegarAConfirmacion(usuario);
    const confirmar = within(formulario()).getByRole('button', {
      name: 'Sí, marcar como no recibida',
    });

    act(function () {
      confirmar.click();
      confirmar.click();
    });

    await waitFor(function () {
      expect(accionSimulada).toHaveBeenCalledTimes(1);
    });
  });

  describe('reintentos', function () {
    it('tras un error, reintentar reenvía exactamente la misma solicitud y clave', async function () {
      accionSimulada
        .mockRejectedValueOnce(new ErrorApi(503, ['No se pudo conectar con el servidor']))
        .mockResolvedValueOnce(CERRADA);
      const usuario = await abrirDetalle();
      await llegarAConfirmacion(usuario);
      const confirmar = within(formulario()).getByRole('button', {
        name: 'Sí, marcar como no recibida',
      });

      await usuario.click(confirmar);
      expect(await within(formulario()).findByRole('alert')).toHaveTextContent(
        'No se pudo conectar con el servidor',
      );
      await usuario.click(
        within(formulario()).getByRole('button', { name: 'Sí, marcar como no recibida' }),
      );

      await waitFor(function () {
        expect(accionSimulada).toHaveBeenCalledTimes(2);
      });
      expect(enviada(1)).toEqual(enviada(0));
      expect(enviada(1).claveIdempotencia).toBe(enviada(0).claveIdempotencia);
    });

    it('una acción nueva genera otra clave', async function () {
      accionSimulada.mockRejectedValue(new ErrorApi(500, ['Falló el servidor']));
      const usuario = await abrirDetalle();
      await llegarAConfirmacion(usuario);
      await usuario.click(
        within(formulario()).getByRole('button', { name: 'Sí, marcar como no recibida' }),
      );
      await within(formulario()).findByRole('alert');
      await usuario.click(within(formulario()).getByRole('button', { name: 'Volver' }));
      await usuario.click(within(formulario()).getByRole('button', { name: 'Cancelar' }));

      await llegarAConfirmacion(usuario);
      await usuario.click(
        within(formulario()).getByRole('button', { name: 'Sí, marcar como no recibida' }),
      );

      await waitFor(function () {
        expect(accionSimulada).toHaveBeenCalledTimes(2);
      });
      expect(enviada(1).claveIdempotencia).not.toBe(enviada(0).claveIdempotencia);
    });

    it('cambiar la nota después de un error envía otra solicitud con otra clave', async function () {
      accionSimulada.mockRejectedValue(new ErrorApi(500, ['Falló el servidor']));
      const usuario = await abrirDetalle();
      await llegarAConfirmacion(usuario, 'Primera nota');
      await usuario.click(
        within(formulario()).getByRole('button', { name: 'Sí, marcar como no recibida' }),
      );
      await within(formulario()).findByRole('alert');
      await usuario.click(within(formulario()).getByRole('button', { name: 'Volver' }));
      await usuario.type(within(formulario()).getByLabelText('Nota'), ' corregida');
      await usuario.click(within(formulario()).getByRole('button', { name: 'Continuar' }));

      await usuario.click(
        within(formulario()).getByRole('button', { name: 'Sí, marcar como no recibida' }),
      );

      await waitFor(function () {
        expect(accionSimulada).toHaveBeenCalledTimes(2);
      });
      expect(enviada(1).nota).toBe('Primera nota corregida');
      expect(enviada(1).claveIdempotencia).not.toBe(enviada(0).claveIdempotencia);
    });
  });

  describe('resultado', function () {
    it('en éxito avisa, actualiza el detalle sin volver a pedirlo y recarga la lista', async function () {
      const usuario = await abrirDetalle();
      await llegarAConfirmacion(usuario);

      await usuario.click(
        within(formulario()).getByRole('button', { name: 'Sí, marcar como no recibida' }),
      );

      expect(await within(panel()).findByRole('status')).toHaveTextContent(
        'La transferencia quedó marcada como no recibida y la excepción se cerró.',
      );
      expect(
        within(panel()).getByRole('listitem', { name: /^Marcada como no recibida el / }),
      ).toBeInTheDocument();
      expect(screen.queryByRole('form', { name: BOTON })).not.toBeInTheDocument();
      expect(within(panel()).queryByRole('button', { name: BOTON })).not.toBeInTheDocument();
      expect(detalleSimulado).toHaveBeenCalledTimes(1);
      await waitFor(function () {
        expect(listarSimulado).toHaveBeenCalledTimes(2);
      });
    });

    it('un error distinto de versión se muestra y deja reintentar', async function () {
      accionSimulada.mockRejectedValueOnce(
        new ErrorApi(
          409,
          ['Esta acción no está disponible para la excepción en su estado actual'],
          {
            statusCode: 409,
            message: 'Esta acción no está disponible para la excepción en su estado actual',
            error: 'Conflict',
          },
        ),
      );
      const usuario = await abrirDetalle();
      await llegarAConfirmacion(usuario);

      await usuario.click(
        within(formulario()).getByRole('button', { name: 'Sí, marcar como no recibida' }),
      );

      expect(await within(formulario()).findByRole('alert')).toHaveTextContent(
        'Esta acción no está disponible para la excepción en su estado actual',
      );
      expect(
        within(formulario()).getByRole('button', { name: 'Sí, marcar como no recibida' }),
      ).toBeEnabled();
      expect(
        within(formulario()).queryByRole('button', { name: 'Recargar detalle' }),
      ).not.toBeInTheDocument();
    });

    it('un conflicto de versión explica que el registro cambió y permite recargar el detalle', async function () {
      accionSimulada.mockRejectedValueOnce(
        new ErrorApi(409, ['La excepción cambió mientras la revisabas; vuelve a cargarla'], {
          statusCode: 409,
          message: 'La excepción cambió mientras la revisabas; vuelve a cargarla',
          error: 'Conflict',
          version: 4,
        }),
      );
      const usuario = await abrirDetalle();
      await llegarAConfirmacion(usuario);
      await usuario.click(
        within(formulario()).getByRole('button', { name: 'Sí, marcar como no recibida' }),
      );

      const alerta = await within(formulario()).findByRole('alert');
      expect(alerta).toHaveTextContent(
        'La excepción cambió mientras la revisabas. Recarga el detalle para ver su estado actual antes de intentarlo otra vez.',
      );
      expect(
        within(formulario()).queryByRole('button', { name: 'Sí, marcar como no recibida' }),
      ).not.toBeInTheDocument();
      detalleSimulado.mockResolvedValue(crearDetalle(undefined, { version: 4 }));

      await usuario.click(within(alerta).getByRole('button', { name: 'Recargar detalle' }));

      await waitFor(function () {
        expect(detalleSimulado).toHaveBeenCalledTimes(2);
      });
      expect(screen.queryByRole('form', { name: BOTON })).not.toBeInTheDocument();
      await llegarAConfirmacion(usuario);
      await usuario.click(
        within(formulario()).getByRole('button', { name: 'Sí, marcar como no recibida' }),
      );
      await waitFor(function () {
        expect(accionSimulada).toHaveBeenCalledTimes(2);
      });
      expect(enviada(1).versionEsperada).toBe(4);
      expect(enviada(1).claveIdempotencia).not.toBe(enviada(0).claveIdempotencia);
    });
  });
});
