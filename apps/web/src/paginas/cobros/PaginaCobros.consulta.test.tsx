import type {
  FacturaPorCobrarListada,
  PaginaFacturasPorCobrar,
  PerfilUsuario,
  UsuarioSesion,
} from '@almacenity/tipos';
import { PERMISOS_POR_ROL } from '@almacenity/tipos';
import { screen, within } from '@testing-library/react';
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

const facturasSimulado = vi.mocked(listarFacturasPorCobrar);
const DESCRIPCION =
  'Facturas de pedidos entregados por todos los repartidores. Solo consulta: el cobro lo registra el repartidor.';

const ENCARGADA: UsuarioSesion = { id: 2, nombre: 'Encargada', rol: 'encargada' };
const DUENO: UsuarioSesion = { id: 1, nombre: 'Dueño', rol: 'dueno' };
const DESARROLLADOR: UsuarioSesion = { id: 9, nombre: 'Desarrollador', rol: 'desarrollador' };
const DISTRIBUIDOR: UsuarioSesion = { id: 4, nombre: 'Distribuidor', rol: 'distribuidor' };
const SOLO_VER_TODOS: PerfilUsuario = {
  id: 3,
  nombre: 'Empacador',
  rol: 'empacador',
  permisos: [...PERMISOS_POR_ROL.empacador, 'cobros.ver_todos'],
};
const DISTRIBUIDOR_CON_VER_TODOS: PerfilUsuario = {
  ...DISTRIBUIDOR,
  permisos: [...PERMISOS_POR_ROL.distribuidor, 'cobros.ver_todos'],
};
const ENCARGADA_SIN_VER_TODOS: PerfilUsuario = {
  ...ENCARGADA,
  permisos: PERMISOS_POR_ROL.encargada.filter(function (permiso) {
    return permiso !== 'cobros.ver_todos';
  }),
};

function crearFactura(cambios: Partial<FacturaPorCobrarListada> = {}): FacturaPorCobrarListada {
  return {
    numero: 31,
    fecha: '2026-11-10T15:30:00.000Z',
    fechaVencimiento: '2026-12-10T04:59:59.999Z',
    total: 100000,
    saldo: 80000,
    cliente: { id: 4, nombre: 'Tienda La Esquina' },
    pedido: { numero: 57 },
    pagosPendientes: 25000.5,
    disponible: 54999.5,
    totalAbonado: 20000,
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

function seccion() {
  return screen.getByRole('region', { name: 'Facturas por cobrar' });
}

function esperarSinRegistro(tarjeta: HTMLElement) {
  expect(within(tarjeta).queryByRole('button')).not.toBeInTheDocument();
  expect(within(tarjeta).queryByRole('form')).not.toBeInTheDocument();
  expect(within(tarjeta).queryByRole('textbox')).not.toBeInTheDocument();
  expect(within(tarjeta).queryByRole('radio')).not.toBeInTheDocument();
}

describe('PaginaCobros: facturas por cobrar en modo de consulta', function () {
  beforeEach(function () {
    facturasSimulado.mockReset();
    facturasSimulado.mockResolvedValue(
      crearPagina([
        crearFactura(),
        crearFactura({ numero: 40, saldo: 50000, pagosPendientes: 50000, disponible: 0 }),
      ]),
    );
    vi.mocked(listarTransferenciasPendientes).mockReset();
    vi.mocked(listarTransferenciasPendientes).mockResolvedValue({
      transferencias: [],
      total: 0,
      pagina: 1,
      porPagina: 20,
      totalPaginas: 0,
    });
    vi.mocked(listarTransferenciasEnRevision).mockReset();
    vi.mocked(listarTransferenciasEnRevision).mockResolvedValue({ pagos: [] });
    vi.mocked(listarEfectivoEnRevision).mockReset();
    vi.mocked(listarEfectivoEnRevision).mockResolvedValue({ pagos: [] });
    vi.mocked(obtenerEfectivoPendiente).mockReset();
    vi.mocked(obtenerEfectivoPendiente).mockResolvedValue({ repartidores: [] });
    vi.mocked(listarCuadres).mockReset();
    vi.mocked(listarCuadres).mockResolvedValue({
      cuadres: [],
      total: 0,
      pagina: 1,
      porPagina: 20,
      totalPaginas: 0,
    });
    vi.mocked(listarRepartidoresConCuadres).mockReset();
    vi.mocked(listarRepartidoresConCuadres).mockResolvedValue([]);
  });

  describe('visibilidad', function () {
    it.each([
      ['la encargada', ENCARGADA],
      ['el dueño', DUENO],
      ['el desarrollador', DESARROLLADOR],
      ['quien solo tiene cobros.ver_todos', SOLO_VER_TODOS],
    ])('%s ve Facturas por cobrar como primera sección', async function (_caso, usuario) {
      renderizarComo(usuario, '/cobros');

      expect(await screen.findByRole('listitem', { name: 'Factura #31' })).toBeInTheDocument();
      expect(screen.getAllByRole('heading', { level: 2 })[0]).toHaveTextContent(
        'Facturas por cobrar',
      );
      expect(seccion()).toHaveTextContent(DESCRIPCION);
      expect(facturasSimulado).toHaveBeenCalledTimes(1);
      expect(facturasSimulado).toHaveBeenCalledWith({ pagina: 1 });
    });

    it.each([
      ['la encargada', ENCARGADA, true],
      ['el dueño', DUENO, true],
      ['quien solo tiene cobros.ver_todos', SOLO_VER_TODOS, false],
    ])(
      '%s ve dónde registrar un cobro recibido solo si puede hacerlo',
      async function (_caso, usuario, puede) {
        renderizarComo(usuario, '/cobros');
        await screen.findByRole('listitem', { name: 'Factura #31' });

        const indicacion =
          'Para registrar un cobro recibido por ti, ábrelo desde el detalle de la factura en Facturas.';
        if (puede) {
          expect(seccion()).toHaveTextContent(indicacion);
        } else {
          expect(seccion()).not.toHaveTextContent(indicacion);
        }
      },
    );

    it('una encargada sin cobros.ver_todos no ve la sección ni la consulta', async function () {
      renderizarComo(ENCARGADA_SIN_VER_TODOS, '/cobros');

      expect(
        await screen.findByRole('region', { name: 'Transferencias pendientes' }),
      ).toBeInTheDocument();
      expect(screen.queryByRole('region', { name: 'Facturas por cobrar' })).not.toBeInTheDocument();
      expect(facturasSimulado).not.toHaveBeenCalled();
    });
  });

  describe('sin formulario de registro', function () {
    it.each([
      ['la encargada', ENCARGADA],
      ['quien solo tiene cobros.ver_todos', SOLO_VER_TODOS],
      ['el desarrollador', DESARROLLADOR],
      ['un repartidor con cobros.ver_todos concedido', DISTRIBUIDOR_CON_VER_TODOS],
    ])('%s ve los datos de cada factura sin acciones de cobro', async function (_caso, usuario) {
      renderizarComo(usuario, '/cobros');

      const conDisponible = await screen.findByRole('listitem', { name: 'Factura #31' });
      const sinDisponible = screen.getByRole('listitem', { name: 'Factura #40' });
      expect(conDisponible).toHaveTextContent('Tienda La Esquina');
      expect(conDisponible).toHaveTextContent('Pedido #57');
      expect(conDisponible.textContent?.replace(/\s/g, ' ')).toContain(
        `Disponible para cobrar${formatearPesos(54999.5).replace(/\s/g, ' ')}`,
      );
      esperarSinRegistro(conDisponible);
      esperarSinRegistro(sinDisponible);
      expect(sinDisponible).not.toHaveTextContent('no se puede registrar otro cobro');
      expect(
        within(seccion()).queryByRole('button', { name: /Registrar cobro/ }),
      ).not.toBeInTheDocument();
    });

    it('sin facturas indica que no hay facturas por cobrar', async function () {
      facturasSimulado.mockResolvedValue(crearPagina([]));
      renderizarComo(ENCARGADA, '/cobros');

      expect(await within(seccion()).findByText('No hay facturas por cobrar')).toBeInTheDocument();
      expect(
        within(seccion()).queryByText('No tienes facturas por cobrar'),
      ).not.toBeInTheDocument();
    });
  });

  describe('repartidor', function () {
    it('conserva el registro de cobros y sus textos', async function () {
      renderizarComo(DISTRIBUIDOR, '/cobros');

      const tarjeta = await screen.findByRole('listitem', { name: 'Factura #31' });
      expect(
        within(tarjeta).getByRole('button', { name: 'Registrar cobro de la factura #31' }),
      ).toBeInTheDocument();
      expect(screen.getByRole('listitem', { name: 'Factura #40' })).toHaveTextContent(
        'Los pagos pendientes ya cubren el saldo; no se puede registrar otro cobro.',
      );
      expect(seccion()).not.toHaveTextContent(DESCRIPCION);
    });

    it('sin facturas conserva su mensaje vacío', async function () {
      facturasSimulado.mockResolvedValue(crearPagina([]));
      renderizarComo(DISTRIBUIDOR, '/cobros');

      expect(
        await within(seccion()).findByText('No tienes facturas por cobrar'),
      ).toBeInTheDocument();
    });
  });
});
