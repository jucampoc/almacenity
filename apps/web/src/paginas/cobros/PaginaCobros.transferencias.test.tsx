import type {
  PaginaFacturasPorCobrar,
  PaginaTransferenciasPendientes,
  PerfilUsuario,
  TransferenciaPendiente,
  UsuarioSesion,
} from '@almacenity/tipos';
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
const EMPACADOR: UsuarioSesion = { id: 3, nombre: 'Empacador', rol: 'empacador' };
const ENCARGADA_SIN_CONFIRMAR: PerfilUsuario = {
  ...ENCARGADA,
  permisos: PERMISOS_POR_ROL.encargada.filter(function (permiso) {
    return (
      permiso !== 'pagos.confirmar' &&
      permiso !== 'cuadres.registrar' &&
      permiso !== 'cobros.ver_todos'
    );
  }),
};
const ENCARGADA_SIN_VER_TODOS: PerfilUsuario = {
  ...ENCARGADA,
  permisos: PERMISOS_POR_ROL.encargada.filter(function (permiso) {
    return permiso !== 'cobros.ver_todos';
  }),
};
const DUENO_SIN_VER_TODOS: PerfilUsuario = {
  ...DUENO,
  permisos: PERMISOS_POR_ROL.dueno.filter(function (permiso) {
    return permiso !== 'cobros.ver_todos';
  }),
};
const ENCARGADA_CON_COBROS: PerfilUsuario = {
  ...ENCARGADA,
  permisos: [...PERMISOS_POR_ROL.encargada, 'cobros.registrar'],
};

function crearTransferencia(cambios: Partial<TransferenciaPendiente> = {}): TransferenciaPendiente {
  return {
    id: 90,
    monto: 30000.5,
    fecha: '2026-11-15T14:20:00.000Z',
    recibidoPor: { id: 4, nombre: 'Carlos Repartidor' },
    factura: { numero: 31, saldo: 70000 },
    pedido: { numero: 57 },
    cliente: { nombre: 'Tienda La Esquina' },
    ...cambios,
  };
}

function paginaTransferencias(
  transferencias: TransferenciaPendiente[],
  cambios: Partial<PaginaTransferenciasPendientes> = {},
): PaginaTransferenciasPendientes {
  return {
    transferencias,
    total: transferencias.length,
    pagina: 1,
    porPagina: 20,
    totalPaginas: 1,
    ...cambios,
  };
}

const SIN_FACTURAS: PaginaFacturasPorCobrar = {
  facturas: [],
  total: 0,
  pagina: 1,
  porPagina: 20,
  totalPaginas: 0,
  resumen: { totalPorCobrar: 0, antiguedadPromedioDias: null },
};

function normalizar(texto: string | null): string {
  return (texto ?? '').replace(/\s+/g, ' ');
}

function seccion(nombre: 'Facturas por cobrar' | 'Transferencias pendientes') {
  return screen.getByRole('region', { name: nombre });
}

function tarjeta(id: number) {
  return screen.findByRole('listitem', { name: `Transferencia #${id}` });
}

describe('PaginaCobros: transferencias pendientes', function () {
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
    facturasSimulado.mockResolvedValue(SIN_FACTURAS);
    transferenciasSimulado.mockResolvedValue(paginaTransferencias([crearTransferencia()]));
    efectivoSimulado.mockReset();
    efectivoSimulado.mockResolvedValue({ repartidores: [] });
  });

  describe('permisos', function () {
    it('con solo cobros.registrar, entrar directo termina en /sin-permiso sin consultar', async function () {
      const enrutador = renderizarComo(DISTRIBUIDOR, '/cobros/transferencias');

      await waitFor(function () {
        expect(enrutador.state.location.pathname).toBe('/sin-permiso');
      });
      expect(transferenciasSimulado).not.toHaveBeenCalled();
    });

    it.each([
      ['la encargada', ENCARGADA_SIN_VER_TODOS],
      ['el dueño', DUENO_SIN_VER_TODOS],
    ])(
      '%s sin cobros.ver_todos ve las transferencias y no las facturas',
      async function (_caso, usuario) {
        renderizarComo(usuario, '/cobros/transferencias');

        expect(await tarjeta(90)).toBeInTheDocument();
        expect(screen.getByRole('heading', { level: 1, name: 'Cobros' })).toBeInTheDocument();
        expect(
          screen.queryByRole('region', { name: 'Facturas por cobrar' }),
        ).not.toBeInTheDocument();
        expect(facturasSimulado).not.toHaveBeenCalled();
        expect(transferenciasSimulado).toHaveBeenCalledWith({ pagina: 1 });
      },
    );

    it.each([
      ['el desarrollador', DESARROLLADOR],
      ['una encargada con cobros.registrar concedido', ENCARGADA_CON_COBROS],
    ])(
      '%s con ambos permisos ve solo las transferencias y cambia a facturas desde el submenú',
      async function (_caso, usuario) {
        const actor = userEvent.setup();
        renderizarComo(usuario, '/cobros/transferencias');

        await tarjeta(90);
        expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
        expect(
          screen.queryByRole('region', { name: 'Facturas por cobrar' }),
        ).not.toBeInTheDocument();
        expect(facturasSimulado).not.toHaveBeenCalled();

        await actor.click(
          within(screen.getByRole('navigation', { name: 'Secciones de cobros' })).getByRole(
            'link',
            { name: 'Facturas por cobrar' },
          ),
        );

        expect(
          await within(seccion('Facturas por cobrar')).findByText('No hay facturas por cobrar'),
        ).toBeInTheDocument();
        expect(
          screen.queryByRole('region', { name: 'Transferencias pendientes' }),
        ).not.toBeInTheDocument();
        expect(transferenciasSimulado).toHaveBeenCalledTimes(1);
      },
    );

    it.each([
      ['un empacador', EMPACADOR],
      [
        'una encargada sin pagos.confirmar, cuadres.registrar ni cobros.ver_todos',
        ENCARGADA_SIN_CONFIRMAR,
      ],
    ])(
      '%s sin ninguno de los permisos ve Sin permiso y no consulta',
      async function (_caso, usuario) {
        renderizarComo(usuario, '/cobros/transferencias');

        expect(await screen.findByRole('heading', { name: 'Sin permiso' })).toBeInTheDocument();
        expect(facturasSimulado).not.toHaveBeenCalled();
        expect(transferenciasSimulado).not.toHaveBeenCalled();
      },
    );
  });

  describe('contenido', function () {
    it('muestra fecha, factura, pedido, cliente, monto y quién recibió, con la acción de confirmar', async function () {
      renderizarComo(ENCARGADA, '/cobros/transferencias');

      const transferencia = await tarjeta(90);
      expect(screen.getByText('1 transferencia pendiente')).toBeInTheDocument();
      expect(
        within(transferencia).getByRole('heading', { name: 'Factura #31' }),
      ).toBeInTheDocument();
      const texto = normalizar(transferencia.textContent);
      expect(texto).toContain('Tienda La Esquina');
      expect(texto).toContain(normalizar(formatearPesos(30000.5)));
      expect(texto).toContain(`Fecha${normalizar(formatearFechaHora('2026-11-15T14:20:00.000Z'))}`);
      expect(texto).toContain('PedidoPedido #57');
      expect(texto).toContain('Recibido porCarlos Repartidor');
      expect(texto).not.toMatch(/teléfono|dirección|costo/i);
      expect(
        within(transferencia)
          .getAllByRole('button')
          .map(function (boton) {
            return boton.getAttribute('aria-label');
          }),
      ).toEqual(['Confirmar transferencia de la factura #31']);
      expect(within(transferencia).queryByRole('link')).not.toBeInTheDocument();
    });

    it('lista varias transferencias en el orden de la api', async function () {
      transferenciasSimulado.mockResolvedValue(
        paginaTransferencias([
          crearTransferencia({ id: 7 }),
          crearTransferencia({ id: 3, factura: { numero: 12, saldo: 5000 } }),
        ]),
      );
      renderizarComo(ENCARGADA, '/cobros/transferencias');

      await tarjeta(7);
      expect(screen.getByText('2 transferencias pendientes')).toBeInTheDocument();
      expect(
        within(screen.getByRole('list', { name: 'Transferencias pendientes' }))
          .getAllByRole('listitem')
          .map(function (item) {
            return item.getAttribute('aria-label');
          }),
      ).toEqual(['Transferencia #7', 'Transferencia #3']);
    });
  });

  describe('estados', function () {
    it('muestra la carga mientras consulta', async function () {
      transferenciasSimulado.mockReturnValue(new Promise(function () {}));
      renderizarComo(ENCARGADA, '/cobros/transferencias');

      expect(await screen.findByRole('status')).toHaveTextContent('Cargando transferencias…');
    });

    it('muestra el vacío sin Cargar más', async function () {
      transferenciasSimulado.mockResolvedValue(paginaTransferencias([]));
      renderizarComo(ENCARGADA, '/cobros/transferencias');

      expect(
        await screen.findByText('No hay transferencias pendientes de confirmar'),
      ).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Cargar más' })).not.toBeInTheDocument();
    });

    it('si falla la consulta inicial muestra el error y Reintentar vuelve a consultar', async function () {
      const usuario = userEvent.setup();
      transferenciasSimulado
        .mockRejectedValueOnce(new ErrorApi(500, ['Falló la consulta']))
        .mockResolvedValueOnce(paginaTransferencias([crearTransferencia()]));
      renderizarComo(ENCARGADA, '/cobros/transferencias');

      expect(await screen.findByRole('alert')).toHaveTextContent('Falló la consulta');
      await usuario.click(screen.getByRole('button', { name: 'Reintentar' }));

      expect(await tarjeta(90)).toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(transferenciasSimulado).toHaveBeenCalledTimes(2);
      expect(transferenciasSimulado).toHaveBeenLastCalledWith({ pagina: 1 });
    });

    it('con ambos permisos, un error en transferencias no afecta la vista de facturas', async function () {
      const usuario = userEvent.setup();
      transferenciasSimulado.mockRejectedValue(new ErrorApi(500, ['Falló la consulta']));
      renderizarComo(DESARROLLADOR, '/cobros/transferencias');
      expect(
        await within(seccion('Transferencias pendientes')).findByRole('alert'),
      ).toHaveTextContent('Falló la consulta');

      await usuario.click(
        within(screen.getByRole('navigation', { name: 'Secciones de cobros' })).getByRole('link', {
          name: 'Facturas por cobrar',
        }),
      );

      expect(
        await within(seccion('Facturas por cobrar')).findByText('No hay facturas por cobrar'),
      ).toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  describe('paginación', function () {
    const PRIMERA = paginaTransferencias([crearTransferencia({ id: 9 })], {
      total: 2,
      totalPaginas: 2,
    });
    const SEGUNDA = paginaTransferencias([crearTransferencia({ id: 8 })], {
      total: 2,
      pagina: 2,
      totalPaginas: 2,
    });

    it('Cargar más agrega la página siguiente y desaparece al llegar al final', async function () {
      const usuario = userEvent.setup();
      transferenciasSimulado.mockResolvedValueOnce(PRIMERA).mockResolvedValueOnce(SEGUNDA);
      renderizarComo(ENCARGADA, '/cobros/transferencias');
      await tarjeta(9);
      const boton = screen.getByRole('button', { name: 'Cargar más' });
      expect(boton.className).toContain('min-h-12');

      await usuario.click(boton);

      expect(await tarjeta(8)).toBeInTheDocument();
      expect(screen.getByRole('listitem', { name: 'Transferencia #9' })).toBeInTheDocument();
      expect(transferenciasSimulado).toHaveBeenLastCalledWith({ pagina: 2 });
      expect(screen.queryByRole('button', { name: 'Cargar más' })).not.toBeInTheDocument();
    });

    it('si falla la página siguiente conserva las anteriores y reintenta solo esa página', async function () {
      const usuario = userEvent.setup();
      transferenciasSimulado
        .mockResolvedValueOnce(PRIMERA)
        .mockRejectedValueOnce(new ErrorApi(500, ['Falló la página']))
        .mockResolvedValueOnce(SEGUNDA);
      renderizarComo(ENCARGADA, '/cobros/transferencias');
      await tarjeta(9);

      await usuario.click(screen.getByRole('button', { name: 'Cargar más' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('Falló la página');
      expect(screen.getByRole('listitem', { name: 'Transferencia #9' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Cargar más' })).not.toBeInTheDocument();

      await usuario.click(screen.getByRole('button', { name: 'Reintentar' }));

      expect(await tarjeta(8)).toBeInTheDocument();
      expect(screen.getByRole('listitem', { name: 'Transferencia #9' })).toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(transferenciasSimulado).toHaveBeenCalledTimes(3);
      expect(transferenciasSimulado).toHaveBeenLastCalledWith({ pagina: 2 });
    });
  });
});
