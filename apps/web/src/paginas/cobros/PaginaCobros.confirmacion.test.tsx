import type {
  PagoHistorialCobro,
  PaginaHistorialCobros,
  RespuestaConfirmarTransferencia,
  UsuarioSesion,
} from '@almacenity/tipos';
import { QueryClient } from '@tanstack/react-query';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ErrorApi } from '../../api/cliente';
import {
  clavesFinanzas,
  confirmarTransferencia,
  listarCuadres,
  listarEfectivoEnRevision,
  listarFacturasPorCobrar,
  listarHistorialCobros,
  listarRepartidoresConCuadres,
  obtenerEfectivoPendiente,
} from '../../api/finanzas';
import { renderizarComo } from '../../pruebas/catalogo';
import { formatearPesos } from '../../utilidades/formato';

vi.mock('../../api/finanzas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/finanzas')>();
  return {
    ...original,
    listarFacturasPorCobrar: vi.fn(),
    listarHistorialCobros: vi.fn(),
    confirmarTransferencia: vi.fn(),
    obtenerEfectivoPendiente: vi.fn(),
    listarCuadres: vi.fn(),
    listarRepartidoresConCuadres: vi.fn(),
    listarEfectivoEnRevision: vi.fn(),
  };
});

const transferenciasSimulado = vi.mocked(listarHistorialCobros);
const facturasSimulado = vi.mocked(listarFacturasPorCobrar);
const confirmarSimulado = vi.mocked(confirmarTransferencia);
const ENCARGADA: UsuarioSesion = { id: 2, nombre: 'Encargada', rol: 'encargada' };
const MENSAJE_SALDO =
  'El saldo actual de la factura ($ 20.000) no alcanza para cubrir la transferencia de $ 30.000,5';

function crearTransferencia(cambios: Partial<PagoHistorialCobro> = {}): PagoHistorialCobro {
  return {
    id: 90,
    monto: 30000.5,
    medio: 'transferencia',
    fecha: '2026-11-15T14:20:00.000Z',
    nota: null,
    estado: 'pendiente',
    recibidoPor: { id: 4, nombre: 'Carlos Repartidor' },
    factura: { numero: 31 },
    pedido: { numero: 57 },
    cliente: { id: 4, nombre: 'Tienda La Esquina' },
    ...cambios,
  };
}

function pagina(pagos: PagoHistorialCobro[]): PaginaHistorialCobros {
  return {
    pagos,
    total: pagos.length,
    pagina: 1,
    porPagina: 20,
    totalPaginas: 1,
  };
}

function confirmacion(
  cambios: Partial<RespuestaConfirmarTransferencia['factura']> = {},
): RespuestaConfirmarTransferencia {
  return {
    pago: { id: 90, monto: 30000.5, confirmado: true },
    factura: { numero: 31, saldo: 39999.5, estado: 'pendiente', ...cambios },
  };
}

function pendiente<T>() {
  let resolver: (valor: T) => void = function () {};
  let rechazar: (error: unknown) => void = function () {};
  const promesa = new Promise<T>(function (resolucion, rechazo) {
    resolver = resolucion;
    rechazar = rechazo;
  });
  return { promesa, resolver, rechazar };
}

const NOMBRE_TARJETA = `Cobro de ${formatearPesos(30000.5)} en la factura #31`;

function tarjeta() {
  return screen.getByRole('listitem', { name: NOMBRE_TARJETA });
}

function dialogo() {
  return within(tarjeta()).getByRole('alertdialog');
}

async function abrir() {
  const usuario = userEvent.setup();
  renderizarComo(ENCARGADA, '/cobros/historial?mostrar=transferencias');
  await screen.findByRole('listitem', { name: NOMBRE_TARJETA });
  return usuario;
}

async function abrirDialogo(usuario: ReturnType<typeof userEvent.setup>) {
  await usuario.click(
    within(tarjeta()).getByRole('button', { name: 'Confirmar transferencia de la factura #31' }),
  );
}

describe('PaginaCobros: confirmación de transferencias', function () {
  beforeEach(function () {
    vi.mocked(listarEfectivoEnRevision).mockReset();
    vi.mocked(listarEfectivoEnRevision).mockResolvedValue({ pagos: [] });
    vi.mocked(listarRepartidoresConCuadres).mockReset();
    vi.mocked(listarRepartidoresConCuadres).mockResolvedValue([]);
    vi.mocked(listarCuadres).mockReset();
    vi.mocked(listarCuadres).mockResolvedValue({
      cuadres: [],
      total: 0,
      pagina: 1,
      porPagina: 20,
      totalPaginas: 0,
    });
    transferenciasSimulado.mockReset();
    facturasSimulado.mockReset();
    confirmarSimulado.mockReset();
    transferenciasSimulado.mockResolvedValue(pagina([crearTransferencia()]));
    confirmarSimulado.mockResolvedValue(confirmacion());
    facturasSimulado.mockResolvedValue({
      facturas: [],
      total: 0,
      pagina: 1,
      porPagina: 20,
      totalPaginas: 0,
      resumen: { totalPorCobrar: 0, antiguedadPromedioDias: null },
    });
    vi.mocked(obtenerEfectivoPendiente).mockReset();
    vi.mocked(obtenerEfectivoPendiente).mockResolvedValue({ repartidores: [] });
  });

  afterEach(function () {
    vi.restoreAllMocks();
  });

  describe('confirmación explícita', function () {
    it('la acción abre un diálogo con factura, cliente y monto sin enviar nada', async function () {
      const usuario = await abrir();
      const accion = within(tarjeta()).getByRole('button', {
        name: 'Confirmar transferencia de la factura #31',
      });
      expect(accion.className).toContain('min-h-12');

      await usuario.click(accion);

      const ventana = dialogo();
      expect(ventana).toHaveAccessibleName(
        `¿Confirmar la transferencia de ${formatearPesos(30000.5)} de Tienda La Esquina en la factura #31?`,
      );
      expect(ventana).toHaveAccessibleDescription(
        'Se registrará el pago como recibido en las cuentas de la bodega y se descontará del saldo de la factura. No se puede deshacer.',
      );
      expect(within(ventana).getByRole('button', { name: 'Sí, confirmar' })).toBeEnabled();
      expect(confirmarSimulado).not.toHaveBeenCalled();
    });

    it('Cancelar cierra el diálogo sin enviar y conserva la transferencia', async function () {
      const usuario = await abrir();
      await abrirDialogo(usuario);

      await usuario.click(within(dialogo()).getByRole('button', { name: 'Cancelar' }));

      expect(within(tarjeta()).queryByRole('alertdialog')).not.toBeInTheDocument();
      expect(
        within(tarjeta()).getByRole('button', {
          name: 'Confirmar transferencia de la factura #31',
        }),
      ).toBeInTheDocument();
      expect(confirmarSimulado).not.toHaveBeenCalled();
      expect(transferenciasSimulado).toHaveBeenCalledTimes(1);
    });
  });

  describe('éxito', function () {
    it('confirma con el id, cierra el diálogo, anuncia el saldo y actualiza el historial y las facturas', async function () {
      const usuario = await abrir();
      const invalidar = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
      await abrirDialogo(usuario);
      transferenciasSimulado.mockResolvedValue(pagina([]));

      await usuario.click(within(dialogo()).getByRole('button', { name: 'Sí, confirmar' }));

      expect(await screen.findByRole('status')).toHaveTextContent(
        'Transferencia de $ 30.000,5 confirmada en la factura #31. Saldo actual: $ 39.999,5.',
      );
      expect(confirmarSimulado).toHaveBeenCalledTimes(1);
      expect(confirmarSimulado).toHaveBeenCalledWith(90);
      expect(
        invalidar.mock.calls.map(function ([filtro]) {
          return filtro?.queryKey;
        }),
      ).toEqual(
        expect.arrayContaining([
          clavesFinanzas.transferenciasPendientes,
          clavesFinanzas.facturasPorCobrar,
          clavesFinanzas.historialCobros,
        ]),
      );
      await waitFor(function () {
        expect(transferenciasSimulado).toHaveBeenCalledTimes(2);
      });
      expect(await screen.findByText('No hay transferencias pendientes')).toBeInTheDocument();
      expect(transferenciasSimulado).toHaveBeenLastCalledWith({
        pagina: 1,
        porPagina: 20,
        medio: 'transferencia',
        estado: 'pendiente',
      });
    });

    it('si la factura queda pagada lo anuncia', async function () {
      const usuario = await abrir();
      confirmarSimulado.mockResolvedValue(confirmacion({ saldo: 0, estado: 'pagada' }));
      await abrirDialogo(usuario);

      await usuario.click(within(dialogo()).getByRole('button', { name: 'Sí, confirmar' }));

      expect(await screen.findByRole('status')).toHaveTextContent(
        'Transferencia de $ 30.000,5 confirmada en la factura #31. La factura quedó pagada.',
      );
    });
  });

  describe('envíos duplicados', function () {
    it('mientras procesa deshabilita el diálogo y un doble clic envía una sola vez', async function () {
      const usuario = await abrir();
      const espera = pendiente<RespuestaConfirmarTransferencia>();
      confirmarSimulado.mockReturnValueOnce(espera.promesa);
      await abrirDialogo(usuario);
      const boton = within(dialogo()).getByRole('button', { name: 'Sí, confirmar' });

      await usuario.dblClick(boton);

      expect(within(dialogo()).getByRole('button', { name: 'Confirmando…' })).toBeDisabled();
      expect(within(dialogo()).getByRole('button', { name: 'Cancelar' })).toBeDisabled();
      expect(confirmarSimulado).toHaveBeenCalledTimes(1);

      espera.resolver(confirmacion());

      expect(await screen.findByRole('status')).toBeInTheDocument();
      expect(confirmarSimulado).toHaveBeenCalledTimes(1);
    });

    it('dos clics en el mismo instante envían una sola vez', async function () {
      const usuario = await abrir();
      const espera = pendiente<RespuestaConfirmarTransferencia>();
      confirmarSimulado.mockReturnValueOnce(espera.promesa);
      await abrirDialogo(usuario);
      const boton = within(dialogo()).getByRole('button', { name: 'Sí, confirmar' });

      fireEvent.click(boton);
      fireEvent.click(boton);

      await waitFor(function () {
        expect(confirmarSimulado).toHaveBeenCalled();
      });
      await new Promise(function (resolver) {
        setTimeout(resolver, 20);
      });
      expect(confirmarSimulado).toHaveBeenCalledTimes(1);
      espera.resolver(confirmacion());
      await screen.findByRole('status');
    });
  });

  describe('errores', function () {
    it.each([
      [409, MENSAJE_SALDO],
      [409, 'La factura de esta transferencia está anulada'],
      [500, 'Error del servidor'],
    ])(
      'con %s muestra "%s" en el diálogo, conserva la transferencia y no actualiza',
      async function (estado, mensaje) {
        const usuario = await abrir();
        const invalidar = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
        confirmarSimulado.mockRejectedValueOnce(new ErrorApi(estado, [mensaje]));
        await abrirDialogo(usuario);

        await usuario.click(within(dialogo()).getByRole('button', { name: 'Sí, confirmar' }));

        expect(await within(dialogo()).findByRole('alert')).toHaveTextContent(mensaje);
        expect(tarjeta()).toBeInTheDocument();
        expect(within(dialogo()).getByRole('button', { name: 'Sí, confirmar' })).toBeEnabled();
        expect(screen.queryByRole('status')).not.toBeInTheDocument();
        expect(invalidar).not.toHaveBeenCalled();
        expect(transferenciasSimulado).toHaveBeenCalledTimes(1);
      },
    );

    it('tras un error permite reintentar con el mismo id hasta confirmar', async function () {
      const usuario = await abrir();
      const espera = pendiente<RespuestaConfirmarTransferencia>();
      confirmarSimulado
        .mockRejectedValueOnce(new ErrorApi(503, ['No se pudo conectar con el servidor']))
        .mockReturnValueOnce(espera.promesa);
      await abrirDialogo(usuario);
      await usuario.click(within(dialogo()).getByRole('button', { name: 'Sí, confirmar' }));
      await within(dialogo()).findByRole('alert');

      await usuario.click(within(dialogo()).getByRole('button', { name: 'Sí, confirmar' }));

      expect(within(dialogo()).queryByRole('alert')).not.toBeInTheDocument();
      espera.resolver(confirmacion());
      expect(await screen.findByRole('status')).toBeInTheDocument();
      expect(within(tarjeta()).queryByRole('alertdialog')).not.toBeInTheDocument();
      expect(confirmarSimulado).toHaveBeenCalledTimes(2);
      expect(confirmarSimulado.mock.calls).toEqual([[90], [90]]);
    });

    it('cancelar después de un error y volver a abrir muestra el diálogo limpio', async function () {
      const usuario = await abrir();
      confirmarSimulado.mockRejectedValueOnce(new ErrorApi(409, [MENSAJE_SALDO]));
      await abrirDialogo(usuario);
      await usuario.click(within(dialogo()).getByRole('button', { name: 'Sí, confirmar' }));
      await within(dialogo()).findByRole('alert');

      await usuario.click(within(dialogo()).getByRole('button', { name: 'Cancelar' }));
      await abrirDialogo(usuario);

      expect(within(dialogo()).queryByRole('alert')).not.toBeInTheDocument();
      expect(confirmarSimulado).toHaveBeenCalledTimes(1);
    });
  });
});
