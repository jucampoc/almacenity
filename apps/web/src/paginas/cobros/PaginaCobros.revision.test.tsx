import type { PagoEnRevision, PerfilUsuario, UsuarioSesion } from '@almacenity/tipos';
import { PERMISOS_POR_ROL } from '@almacenity/tipos';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ErrorApi } from '../../api/cliente';
import {
  listarCuadres,
  listarEfectivoEnRevision,
  listarFacturasPorCobrar,
  listarRepartidoresConCuadres,
  listarTransferenciasEnRevision,
  listarTransferenciasPendientes,
  obtenerEfectivoPendiente,
} from '../../api/finanzas';
import { renderizarComo } from '../../pruebas/catalogo';
import { formatearFechaHora } from '../../utilidades/fechas';
import { formatearPesos } from '../../utilidades/formato';

vi.mock('../../api/finanzas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/finanzas')>();
  return {
    ...original,
    listarCuadres: vi.fn(),
    listarEfectivoEnRevision: vi.fn(),
    listarFacturasPorCobrar: vi.fn(),
    listarRepartidoresConCuadres: vi.fn(),
    listarTransferenciasEnRevision: vi.fn(),
    listarTransferenciasPendientes: vi.fn(),
    obtenerEfectivoPendiente: vi.fn(),
  };
});

const transferenciasRevision = vi.mocked(listarTransferenciasEnRevision);
const efectivoRevision = vi.mocked(listarEfectivoEnRevision);
const transferenciasPendientes = vi.mocked(listarTransferenciasPendientes);
const MOTIVO = 'Factura anulada; requiere revisión manual';

const ENCARGADA: UsuarioSesion = { id: 2, nombre: 'Encargada', rol: 'encargada' };
const DISTRIBUIDOR: UsuarioSesion = { id: 4, nombre: 'Distribuidor', rol: 'distribuidor' };
const SOLO_CONFIRMA: PerfilUsuario = {
  id: 3,
  nombre: 'Empacador',
  rol: 'empacador',
  permisos: [...PERMISOS_POR_ROL.empacador, 'pagos.confirmar'],
};
const SOLO_CUADRA: PerfilUsuario = {
  ...SOLO_CONFIRMA,
  permisos: [...PERMISOS_POR_ROL.empacador, 'cuadres.registrar'],
};

function crearPago(cambios: Partial<PagoEnRevision> = {}): PagoEnRevision {
  return {
    id: 70,
    monto: 5000.5,
    fecha: '2026-11-16T15:00:00.000Z',
    factura: { numero: 31 },
    pedido: { numero: 57 },
    cliente: { nombre: 'Tienda La Esquina' },
    recibidoPor: { id: 4, nombre: 'Carlos Repartidor' },
    motivo: MOTIVO,
    ...cambios,
  };
}

function normalizar(texto: string | null): string {
  return (texto ?? '').replace(/\s+/g, ' ').trim();
}

function region(nombre: string) {
  return screen.getByRole('region', { name: nombre });
}

function titulos() {
  return screen.getAllByRole('heading', { level: 2 }).map(function (titulo) {
    return titulo.textContent;
  });
}

describe('PaginaCobros: pagos en revisión', function () {
  beforeEach(function () {
    transferenciasRevision.mockReset();
    efectivoRevision.mockReset();
    transferenciasPendientes.mockReset();
    vi.mocked(listarFacturasPorCobrar).mockReset();
    vi.mocked(obtenerEfectivoPendiente).mockReset();
    vi.mocked(listarCuadres).mockReset();
    vi.mocked(listarRepartidoresConCuadres).mockReset();
    transferenciasRevision.mockResolvedValue({ pagos: [crearPago()] });
    efectivoRevision.mockResolvedValue({
      pagos: [crearPago({ id: 80, monto: 3000, factura: { numero: 40 }, pedido: { numero: 66 } })],
    });
    transferenciasPendientes.mockResolvedValue({
      transferencias: [],
      total: 0,
      pagina: 1,
      porPagina: 20,
      totalPaginas: 0,
    });
    vi.mocked(obtenerEfectivoPendiente).mockResolvedValue({ repartidores: [] });
    vi.mocked(listarCuadres).mockResolvedValue({
      cuadres: [],
      total: 0,
      pagina: 1,
      porPagina: 20,
      totalPaginas: 0,
    });
    vi.mocked(listarRepartidoresConCuadres).mockResolvedValue([]);
    vi.mocked(listarFacturasPorCobrar).mockResolvedValue({
      facturas: [],
      total: 0,
      pagina: 1,
      porPagina: 20,
      totalPaginas: 0,
      resumen: { totalPorCobrar: 0, antiguedadPromedioDias: null },
    });
  });

  describe('permisos y separación', function () {
    it('la encargada ve cada revisión en la vista de su bandeja, separada de los pagos normales', async function () {
      const usuario = userEvent.setup();
      renderizarComo(ENCARGADA, '/cobros/transferencias');

      expect(
        await screen.findByRole('region', { name: 'Transferencias en revisión' }),
      ).toBeInTheDocument();
      expect(titulos()).toEqual(['Transferencias pendientes', 'Transferencias en revisión']);
      expect(
        within(region('Transferencias pendientes')).queryByRole('listitem', {
          name: /en revisión/,
        }),
      ).not.toBeInTheDocument();
      expect(efectivoRevision).not.toHaveBeenCalled();

      await usuario.click(
        within(screen.getByRole('navigation', { name: 'Secciones de cobros' })).getByRole('link', {
          name: 'Efectivo pendiente de cuadre',
        }),
      );

      expect(
        await screen.findByRole('region', { name: 'Efectivo en revisión' }),
      ).toBeInTheDocument();
      expect(titulos()).toEqual(['Efectivo pendiente de cuadre', 'Efectivo en revisión']);
      expect(
        within(region('Efectivo pendiente de cuadre')).queryByRole('listitem', {
          name: /en revisión/,
        }),
      ).not.toBeInTheDocument();
    });

    it('con solo pagos.confirmar ve únicamente las transferencias en revisión', async function () {
      renderizarComo(SOLO_CONFIRMA, '/cobros');

      expect(
        await screen.findByRole('region', { name: 'Transferencias en revisión' }),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole('region', { name: 'Efectivo en revisión' }),
      ).not.toBeInTheDocument();
      expect(efectivoRevision).not.toHaveBeenCalled();
    });

    it('con solo cuadres.registrar ve únicamente el efectivo en revisión', async function () {
      renderizarComo(SOLO_CUADRA, '/cobros');

      expect(
        await screen.findByRole('region', { name: 'Efectivo en revisión' }),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole('region', { name: 'Transferencias en revisión' }),
      ).not.toBeInTheDocument();
      expect(transferenciasRevision).not.toHaveBeenCalled();
    });

    it('el distribuidor no ve ni consulta las secciones de revisión', async function () {
      vi.mocked(listarFacturasPorCobrar).mockResolvedValue({
        facturas: [],
        total: 0,
        pagina: 1,
        porPagina: 20,
        totalPaginas: 0,
        resumen: { totalPorCobrar: 0, antiguedadPromedioDias: null },
      });
      renderizarComo(DISTRIBUIDOR, '/cobros');

      expect(await screen.findByText('No tienes facturas por cobrar')).toBeInTheDocument();
      expect(transferenciasRevision).not.toHaveBeenCalled();
      expect(efectivoRevision).not.toHaveBeenCalled();
    });
  });

  describe('contenido', function () {
    it('muestra factura, pedido, cliente, quién recibió, monto, fecha y el motivo, sin acciones', async function () {
      const usuario = userEvent.setup();
      renderizarComo(ENCARGADA, '/cobros/transferencias');

      const seccion = await screen.findByRole('region', { name: 'Transferencias en revisión' });
      expect(seccion).toHaveTextContent('No se pueden confirmar; revísalas manualmente.');
      const tarjeta = within(seccion).getByRole('listitem', {
        name: 'Pago en revisión de la factura #31',
      });
      expect(normalizar(tarjeta.textContent)).toBe(
        normalizar(
          `Factura #31 · Pedido #57${formatearPesos(5000.5)}Tienda La Esquina` +
            `Recibido por Carlos Repartidor · ${formatearFechaHora('2026-11-16T15:00:00.000Z')}${MOTIVO}`,
        ),
      );
      expect(within(seccion).queryByRole('button')).not.toBeInTheDocument();
      expect(within(seccion).queryByRole('textbox')).not.toBeInTheDocument();
      expect(seccion.textContent).not.toMatch(/teléfono|dirección|costo|saldo/i);

      await usuario.click(
        within(screen.getByRole('navigation', { name: 'Secciones de cobros' })).getByRole('link', {
          name: 'Efectivo pendiente de cuadre',
        }),
      );
      const efectivo = await screen.findByRole('region', { name: 'Efectivo en revisión' });
      expect(efectivo).toHaveTextContent('No entra en los cuadres; revísalo manualmente.');
      expect(
        within(efectivo).getByRole('listitem', { name: 'Pago en revisión de la factura #40' }),
      ).toHaveTextContent(MOTIVO);
      expect(within(efectivo).queryByRole('button')).not.toBeInTheDocument();
    });

    it('lista los pagos en el orden de la api', async function () {
      transferenciasRevision.mockResolvedValue({
        pagos: [crearPago({ id: 2, factura: { numero: 9 } }), crearPago({ id: 1 })],
      });
      renderizarComo(SOLO_CONFIRMA, '/cobros');

      const seccion = await screen.findByRole('region', { name: 'Transferencias en revisión' });
      expect(
        within(within(seccion).getByRole('list'))
          .getAllByRole('listitem')
          .map(function (item) {
            return item.getAttribute('aria-label');
          }),
      ).toEqual(['Pago en revisión de la factura #9', 'Pago en revisión de la factura #31']);
    });
  });

  describe('estados', function () {
    it('sin pagos en revisión las secciones no aparecen', async function () {
      transferenciasRevision.mockResolvedValue({ pagos: [] });
      efectivoRevision.mockResolvedValue({ pagos: [] });
      renderizarComo(ENCARGADA, '/cobros/efectivo');

      expect(await screen.findByText('No hay efectivo pendiente de cuadre')).toBeInTheDocument();
      await waitFor(function () {
        expect(efectivoRevision).toHaveBeenCalledTimes(1);
      });
      expect(transferenciasRevision).not.toHaveBeenCalled();
      expect(
        screen.queryByRole('region', { name: 'Transferencias en revisión' }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole('region', { name: 'Efectivo en revisión' }),
      ).not.toBeInTheDocument();
    });

    it('mientras carga no muestra la sección', function () {
      transferenciasRevision.mockReturnValue(new Promise(function () {}));
      renderizarComo(SOLO_CONFIRMA, '/cobros');

      expect(
        screen.queryByRole('region', { name: 'Transferencias en revisión' }),
      ).not.toBeInTheDocument();
    });

    it('si falla muestra la sección con el error y Reintentar vuelve a consultar solo esa revisión', async function () {
      const usuario = userEvent.setup();
      transferenciasRevision
        .mockRejectedValueOnce(new ErrorApi(500, ['Falló la revisión']))
        .mockResolvedValueOnce({ pagos: [crearPago()] });
      renderizarComo(ENCARGADA, '/cobros/transferencias');

      const seccion = await screen.findByRole('region', { name: 'Transferencias en revisión' });
      const alerta = await within(seccion).findByRole('alert');
      expect(alerta).toHaveTextContent('Falló la revisión');

      await usuario.click(within(alerta).getByRole('button', { name: 'Reintentar' }));

      expect(
        await within(region('Transferencias en revisión')).findByRole('listitem', {
          name: 'Pago en revisión de la factura #31',
        }),
      ).toBeInTheDocument();
      expect(transferenciasRevision).toHaveBeenCalledTimes(2);
      expect(transferenciasPendientes).toHaveBeenCalledTimes(1);
      expect(efectivoRevision).not.toHaveBeenCalled();
    });

    it('un error en la revisión no afecta a las bandejas normales', async function () {
      efectivoRevision.mockRejectedValue(new ErrorApi(500, ['Falló la revisión']));
      renderizarComo(ENCARGADA, '/cobros/efectivo');

      expect(
        await within(
          await screen.findByRole('region', { name: 'Efectivo en revisión' }),
        ).findByRole('alert'),
      ).toHaveTextContent('Falló la revisión');
      expect(
        within(region('Efectivo pendiente de cuadre')).queryByRole('alert'),
      ).not.toBeInTheDocument();
      expect(screen.getAllByRole('alert')).toHaveLength(1);
    });
  });
});
