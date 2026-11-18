import type {
  EfectivoPendiente,
  EfectivoPendienteRepartidor,
  PaginaFacturasPorCobrar,
  PaginaTransferenciasPendientes,
  PerfilUsuario,
  UsuarioSesion,
} from '@almacenity/tipos';
import { PERMISOS_POR_ROL } from '@almacenity/tipos';
import { screen, within } from '@testing-library/react';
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
    listarFacturasPorCobrar: vi.fn(),
    listarTransferenciasPendientes: vi.fn(),
    obtenerEfectivoPendiente: vi.fn(),
    listarCuadres: vi.fn(),
    listarRepartidoresConCuadres: vi.fn(),
    listarTransferenciasEnRevision: vi.fn(),
    listarEfectivoEnRevision: vi.fn(),
  };
});

const facturasSimulado = vi.mocked(listarFacturasPorCobrar);
const transferenciasSimulado = vi.mocked(listarTransferenciasPendientes);
const efectivoSimulado = vi.mocked(obtenerEfectivoPendiente);

const DISTRIBUIDOR: UsuarioSesion = { id: 4, nombre: 'Distribuidor', rol: 'distribuidor' };
const ENCARGADA: UsuarioSesion = { id: 2, nombre: 'Encargada', rol: 'encargada' };
const DUENO: UsuarioSesion = { id: 1, nombre: 'Dueño', rol: 'dueno' };
const DESARROLLADOR: UsuarioSesion = { id: 9, nombre: 'Desarrollador', rol: 'desarrollador' };
const SOLO_CUADRES: PerfilUsuario = {
  id: 3,
  nombre: 'Empacador',
  rol: 'empacador',
  permisos: [...PERMISOS_POR_ROL.empacador, 'cuadres.registrar'],
};
const ENCARGADA_SIN_CUADRES: PerfilUsuario = {
  ...ENCARGADA,
  permisos: PERMISOS_POR_ROL.encargada.filter(function (permiso) {
    return permiso !== 'cuadres.registrar';
  }),
};

const CARLOS: EfectivoPendienteRepartidor = {
  repartidor: { id: 4, nombre: 'Carlos Repartidor' },
  montoEsperado: 15000.3,
  cantidadPagos: 2,
  pagos: [
    {
      id: 70,
      monto: 15000.1,
      fecha: '2026-11-15T14:20:00.000Z',
      factura: { numero: 31 },
      pedido: { numero: 57 },
      cliente: { nombre: 'Tienda La Esquina' },
    },
    {
      id: 71,
      monto: 0.2,
      fecha: '2026-11-16T09:00:00.000Z',
      factura: { numero: 32 },
      pedido: { numero: 58 },
      cliente: { nombre: 'Miscelánea Don Pepe' },
    },
  ],
};

const DIANA: EfectivoPendienteRepartidor = {
  repartidor: { id: 6, nombre: 'Diana Mensajera' },
  montoEsperado: 8000,
  cantidadPagos: 1,
  pagos: [
    {
      id: 80,
      monto: 8000,
      fecha: '2026-11-17T10:00:00.000Z',
      factura: { numero: 40 },
      pedido: { numero: 66 },
      cliente: { nombre: 'Tienda La Esquina' },
    },
  ],
};

const EFECTIVO: EfectivoPendiente = { repartidores: [CARLOS, DIANA] };

const SIN_FACTURAS: PaginaFacturasPorCobrar = {
  facturas: [],
  total: 0,
  pagina: 1,
  porPagina: 20,
  totalPaginas: 0,
};

const TRANSFERENCIAS: PaginaTransferenciasPendientes = {
  transferencias: [
    {
      id: 90,
      monto: 30000.5,
      fecha: '2026-11-15T14:20:00.000Z',
      recibidoPor: { id: 4, nombre: 'Carlos Repartidor' },
      factura: { numero: 31, saldo: 70000 },
      pedido: { numero: 57 },
      cliente: { nombre: 'Tienda La Esquina' },
    },
  ],
  total: 1,
  pagina: 1,
  porPagina: 20,
  totalPaginas: 1,
};

function normalizar(texto: string | null): string {
  return (texto ?? '').replace(/\s+/g, ' ');
}

function seccion(
  nombre: 'Facturas por cobrar' | 'Transferencias pendientes' | 'Efectivo pendiente de cuadre',
) {
  return screen.getByRole('region', { name: nombre });
}

function tarjeta(nombre: string) {
  return screen.findByRole('listitem', { name: `Efectivo de ${nombre}` });
}

describe('PaginaCobros: efectivo pendiente de cuadre', function () {
  beforeEach(function () {
    vi.mocked(listarTransferenciasEnRevision).mockReset();
    vi.mocked(listarTransferenciasEnRevision).mockResolvedValue({ pagos: [] });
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
    facturasSimulado.mockReset();
    transferenciasSimulado.mockReset();
    efectivoSimulado.mockReset();
    facturasSimulado.mockResolvedValue(SIN_FACTURAS);
    transferenciasSimulado.mockResolvedValue(TRANSFERENCIAS);
    efectivoSimulado.mockResolvedValue(EFECTIVO);
  });

  describe('permisos', function () {
    it('con solo cuadres.registrar ve únicamente el efectivo pendiente', async function () {
      renderizarComo(SOLO_CUADRES, '/cobros');

      expect(await tarjeta('Carlos Repartidor')).toBeInTheDocument();
      expect(screen.getByRole('heading', { level: 1, name: 'Cobros' })).toBeInTheDocument();
      expect(
        screen.getAllByRole('heading', { level: 2 }).map(function (titulo) {
          return titulo.textContent;
        }),
      ).toEqual(['Efectivo pendiente de cuadre', 'Historial de cuadres']);
      expect(facturasSimulado).not.toHaveBeenCalled();
      expect(transferenciasSimulado).not.toHaveBeenCalled();
      expect(efectivoSimulado).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['la encargada', ENCARGADA],
      ['el dueño', DUENO],
    ])('%s ve transferencias y efectivo bajo un solo título', async function (_caso, usuario) {
      renderizarComo(usuario, '/cobros');

      await tarjeta('Carlos Repartidor');
      expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
      expect(
        screen.getAllByRole('heading', { level: 2 }).map(function (titulo) {
          return titulo.textContent;
        }),
      ).toEqual([
        'Facturas por cobrar',
        'Transferencias pendientes',
        'Efectivo pendiente de cuadre',
        'Historial de cuadres',
      ]);
      expect(facturasSimulado).toHaveBeenCalledTimes(1);
    });

    it('el desarrollador ve las tres secciones bajo un solo título', async function () {
      renderizarComo(DESARROLLADOR, '/cobros');

      await tarjeta('Carlos Repartidor');
      expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
      expect(
        screen.getAllByRole('heading', { level: 2 }).map(function (titulo) {
          return titulo.textContent;
        }),
      ).toEqual([
        'Facturas por cobrar',
        'Transferencias pendientes',
        'Efectivo pendiente de cuadre',
        'Historial de cuadres',
      ]);
    });

    it.each([
      ['el distribuidor', DISTRIBUIDOR],
      ['una encargada sin cuadres.registrar', ENCARGADA_SIN_CUADRES],
    ])('%s no ve el efectivo ni lo consulta', async function (_caso, usuario) {
      renderizarComo(usuario, '/cobros');

      expect(await screen.findByRole('heading', { level: 1, name: 'Cobros' })).toBeInTheDocument();
      expect(
        screen.queryByRole('region', { name: 'Efectivo pendiente de cuadre' }),
      ).not.toBeInTheDocument();
      expect(efectivoSimulado).not.toHaveBeenCalled();
    });
  });

  describe('contenido', function () {
    it('muestra por repartidor su nombre, monto esperado, cantidad y el detalle de cada pago', async function () {
      renderizarComo(SOLO_CUADRES, '/cobros');

      const carlos = await tarjeta('Carlos Repartidor');
      expect(
        within(carlos).getByRole('heading', { name: 'Carlos Repartidor' }),
      ).toBeInTheDocument();
      const texto = normalizar(carlos.textContent);
      expect(texto).toContain(`Monto esperado${normalizar(formatearPesos(15000.3))}`);
      expect(texto).toContain('2 pagos');
      const pagos = within(
        within(carlos).getByRole('list', { name: 'Pagos en efectivo de Carlos Repartidor' }),
      ).getAllByRole('listitem');
      expect(
        pagos.map(function (pago) {
          return pago.getAttribute('aria-label');
        }),
      ).toEqual(['Pago de la factura #31', 'Pago de la factura #32']);
      expect(normalizar(pagos[0].textContent)).toBe(
        normalizar(
          `Factura #31 · Pedido #57${formatearPesos(15000.1)}Tienda La Esquina${formatearFechaHora('2026-11-15T14:20:00.000Z')}`,
        ),
      );
      expect(normalizar(pagos[1].textContent)).toContain('Miscelánea Don Pepe');
      expect(normalizar(pagos[1].textContent)).toContain(normalizar(formatearPesos(0.2)));
      expect(normalizar((await tarjeta('Diana Mensajera')).textContent)).toContain('1 pago');
    });

    it('respeta el orden de la api y no muestra teléfonos, direcciones ni costos; solo la acción de cuadre', async function () {
      renderizarComo(SOLO_CUADRES, '/cobros');

      await tarjeta('Carlos Repartidor');
      const bandeja = seccion('Efectivo pendiente de cuadre');
      expect(
        within(within(bandeja).getByRole('list', { name: 'Efectivo pendiente por repartidor' }))
          .getAllByRole('listitem', { name: /^Efectivo de/ })
          .map(function (item) {
            return item.getAttribute('aria-label');
          }),
      ).toEqual(['Efectivo de Carlos Repartidor', 'Efectivo de Diana Mensajera']);
      expect(bandeja.textContent).not.toMatch(/teléfono|dirección|costo|saldo/i);
      expect(
        within(bandeja)
          .getAllByRole('button')
          .map(function (boton) {
            return boton.getAttribute('aria-label');
          }),
      ).toEqual(['Registrar cuadre de Carlos Repartidor', 'Registrar cuadre de Diana Mensajera']);
      expect(within(bandeja).queryByRole('form')).not.toBeInTheDocument();
      expect(within(bandeja).queryByRole('textbox')).not.toBeInTheDocument();
    });
  });

  describe('estados', function () {
    it('muestra la carga mientras consulta', async function () {
      efectivoSimulado.mockReturnValue(new Promise(function () {}));
      renderizarComo(SOLO_CUADRES, '/cobros');

      expect(await screen.findByRole('status')).toHaveTextContent('Cargando efectivo pendiente…');
    });

    it('muestra el vacío', async function () {
      efectivoSimulado.mockResolvedValue({ repartidores: [] });
      renderizarComo(SOLO_CUADRES, '/cobros');

      expect(await screen.findByText('No hay efectivo pendiente de cuadre')).toBeInTheDocument();
      expect(
        screen.queryByRole('list', { name: 'Efectivo pendiente por repartidor' }),
      ).not.toBeInTheDocument();
    });

    it('si falla muestra el error y Reintentar vuelve a consultar', async function () {
      const usuario = userEvent.setup();
      efectivoSimulado
        .mockRejectedValueOnce(new ErrorApi(500, ['Falló la consulta']))
        .mockResolvedValueOnce(EFECTIVO);
      renderizarComo(SOLO_CUADRES, '/cobros');

      expect(await screen.findByRole('alert')).toHaveTextContent('Falló la consulta');
      await usuario.click(screen.getByRole('button', { name: 'Reintentar' }));

      expect(await tarjeta('Carlos Repartidor')).toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(efectivoSimulado).toHaveBeenCalledTimes(2);
    });
  });

  describe('bandejas independientes', function () {
    it('un error en efectivo no afecta a facturas ni transferencias, y reintentar solo consulta efectivo', async function () {
      const usuario = userEvent.setup();
      efectivoSimulado
        .mockRejectedValueOnce(new ErrorApi(500, ['Falló el efectivo']))
        .mockResolvedValueOnce(EFECTIVO);
      renderizarComo(DESARROLLADOR, '/cobros');

      const alerta = await within(seccion('Efectivo pendiente de cuadre')).findByRole('alert');
      expect(alerta).toHaveTextContent('Falló el efectivo');
      expect(
        await within(seccion('Transferencias pendientes')).findByRole('listitem', {
          name: 'Transferencia #90',
        }),
      ).toBeInTheDocument();
      expect(
        await within(seccion('Facturas por cobrar')).findByText('No hay facturas por cobrar'),
      ).toBeInTheDocument();
      expect(screen.getAllByRole('alert')).toHaveLength(1);

      await usuario.click(within(alerta).getByRole('button', { name: 'Reintentar' }));

      expect(await tarjeta('Carlos Repartidor')).toBeInTheDocument();
      expect(efectivoSimulado).toHaveBeenCalledTimes(2);
      expect(transferenciasSimulado).toHaveBeenCalledTimes(1);
      expect(facturasSimulado).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['transferencias', 'Transferencias pendientes'],
      ['facturas', 'Facturas por cobrar'],
    ] as const)('un error en %s no afecta al efectivo', async function (bandeja, titulo) {
      const error = new ErrorApi(500, ['Falló otra bandeja']);
      if (bandeja === 'transferencias') {
        transferenciasSimulado.mockRejectedValue(error);
      } else {
        facturasSimulado.mockRejectedValue(error);
      }
      renderizarComo(DESARROLLADOR, '/cobros');

      expect(await within(seccion(titulo)).findByRole('alert')).toHaveTextContent(
        'Falló otra bandeja',
      );
      expect(await tarjeta('Carlos Repartidor')).toBeInTheDocument();
      expect(
        within(seccion('Efectivo pendiente de cuadre')).queryByRole('alert'),
      ).not.toBeInTheDocument();
      expect(efectivoSimulado).toHaveBeenCalledTimes(1);
    });
  });
});
