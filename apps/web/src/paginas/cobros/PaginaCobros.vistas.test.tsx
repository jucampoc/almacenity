import type { PerfilUsuario, UsuarioSesion } from '@almacenity/tipos';
import { PERMISOS_POR_ROL } from '@almacenity/tipos';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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

vi.mock('../../api/finanzas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/finanzas')>();
  return {
    ...original,
    listarFacturasPorCobrar: vi.fn(),
    listarTransferenciasPendientes: vi.fn(),
    listarTransferenciasEnRevision: vi.fn(),
    obtenerEfectivoPendiente: vi.fn(),
    listarEfectivoEnRevision: vi.fn(),
    listarCuadres: vi.fn(),
    listarRepartidoresConCuadres: vi.fn(),
  };
});

const facturas = vi.mocked(listarFacturasPorCobrar);
const transferencias = vi.mocked(listarTransferenciasPendientes);
const transferenciasRevision = vi.mocked(listarTransferenciasEnRevision);
const efectivo = vi.mocked(obtenerEfectivoPendiente);
const efectivoRevision = vi.mocked(listarEfectivoEnRevision);
const cuadres = vi.mocked(listarCuadres);
const repartidores = vi.mocked(listarRepartidoresConCuadres);

const TODAS = [
  'Facturas por cobrar',
  'Transferencias pendientes',
  'Efectivo pendiente de cuadre',
  'Historial de cuadres',
  'Excepciones de pagos',
];
const DISTRIBUIDOR: UsuarioSesion = { id: 4, nombre: 'Distribuidor', rol: 'distribuidor' };
const ENCARGADA: UsuarioSesion = { id: 2, nombre: 'Encargada', rol: 'encargada' };
const DUENO: UsuarioSesion = { id: 1, nombre: 'Dueño', rol: 'dueno' };
const DESARROLLADOR: UsuarioSesion = { id: 9, nombre: 'Desarrollador', rol: 'desarrollador' };
const EMPACADOR: UsuarioSesion = { id: 3, nombre: 'Empacador', rol: 'empacador' };
const SOLO_CONFIRMA: PerfilUsuario = {
  id: 5,
  nombre: 'Empacador',
  rol: 'empacador',
  permisos: [...PERMISOS_POR_ROL.empacador, 'pagos.confirmar'],
};
const SOLO_CUADRES: PerfilUsuario = {
  id: 6,
  nombre: 'Empacador',
  rol: 'empacador',
  permisos: [...PERMISOS_POR_ROL.empacador, 'cuadres.registrar'],
};

const PAGINA_VACIA = { total: 0, pagina: 1, porPagina: 20, totalPaginas: 0 };

function submenu() {
  return screen.queryByRole('navigation', { name: 'Secciones de cobros' });
}

function opciones() {
  const menu = submenu();
  return menu
    ? within(menu)
        .getAllByRole('link')
        .map(function (enlace) {
          return enlace.textContent;
        })
    : [];
}

function enlace(nombre: string) {
  const menu = submenu();
  if (!menu) {
    throw new Error('Sin submenú de cobros');
  }
  return within(menu).getByRole('link', { name: nombre });
}

function llamadas() {
  return {
    facturas: facturas.mock.calls.length,
    transferencias: transferencias.mock.calls.length,
    transferenciasRevision: transferenciasRevision.mock.calls.length,
    efectivo: efectivo.mock.calls.length,
    efectivoRevision: efectivoRevision.mock.calls.length,
    cuadres: cuadres.mock.calls.length,
  };
}

describe('PaginaCobros: vistas y submenú', function () {
  beforeEach(function () {
    for (const simulado of [
      facturas,
      transferencias,
      transferenciasRevision,
      efectivo,
      efectivoRevision,
      cuadres,
      repartidores,
    ]) {
      simulado.mockReset();
    }
    facturas.mockResolvedValue({
      facturas: [],
      ...PAGINA_VACIA,
      resumen: { totalPorCobrar: 0, antiguedadPromedioDias: null },
    });
    transferencias.mockResolvedValue({ transferencias: [], ...PAGINA_VACIA });
    transferenciasRevision.mockResolvedValue({ pagos: [] });
    efectivo.mockResolvedValue({ repartidores: [] });
    efectivoRevision.mockResolvedValue({ pagos: [] });
    cuadres.mockResolvedValue({ cuadres: [], ...PAGINA_VACIA });
    repartidores.mockResolvedValue([]);
  });

  describe('opciones por rol', function () {
    it.each([
      ['la encargada', ENCARGADA, TODAS],
      ['el dueño', DUENO, TODAS],
      ['el desarrollador', DESARROLLADOR, TODAS],
      [
        'con solo cuadres.registrar',
        SOLO_CUADRES,
        ['Efectivo pendiente de cuadre', 'Historial de cuadres'],
      ],
    ])('%s ve solo las vistas que permite su rol', async function (_caso, usuario, esperadas) {
      renderizarComo(usuario, '/cobros');

      await waitFor(function () {
        expect(opciones()).toEqual(esperadas);
      });
    });

    it.each([
      ['el distribuidor', DISTRIBUIDOR, '/cobros/facturas', 'facturas'],
      ['con solo pagos.confirmar', SOLO_CONFIRMA, '/cobros/transferencias', 'transferencias'],
    ] as const)(
      '%s, con una sola vista, entra a ella sin submenú y solo la consulta',
      async function (_caso, usuario, ruta, consultada) {
        const enrutador = renderizarComo(usuario, '/cobros');

        await waitFor(function () {
          expect(enrutador.state.location.pathname).toBe(ruta);
        });
        await waitFor(function () {
          expect(llamadas()[consultada]).toBe(1);
        });
        expect(submenu()).not.toBeInTheDocument();
        const otras = Object.entries(llamadas()).filter(function ([clave]) {
          return clave !== consultada && clave !== 'transferenciasRevision';
        });
        expect(
          otras.every(function ([, total]) {
            return total === 0;
          }),
        ).toBe(true);
      },
    );

    it('sin ningún permiso de cobros la entrada termina en /sin-permiso sin consultar', async function () {
      const enrutador = renderizarComo(EMPACADOR, '/cobros');

      await waitFor(function () {
        expect(enrutador.state.location.pathname).toBe('/sin-permiso');
      });
      expect(
        Object.values(llamadas()).every(function (total) {
          return total === 0;
        }),
      ).toBe(true);
    });

    it.each([
      ['/cobros/facturas', SOLO_CUADRES],
      ['/cobros/transferencias', DISTRIBUIDOR],
      ['/cobros/efectivo', SOLO_CONFIRMA],
      ['/cobros/cuadres', DISTRIBUIDOR],
    ])(
      'entrar directo a %s sin su permiso termina en /sin-permiso',
      async function (ruta, usuario) {
        const enrutador = renderizarComo(usuario, ruta);

        await waitFor(function () {
          expect(enrutador.state.location.pathname).toBe('/sin-permiso');
        });
        expect(
          Object.values(llamadas()).every(function (total) {
            return total === 0;
          }),
        ).toBe(true);
      },
    );
  });

  describe('entrada y URL', function () {
    it('la entrada abre la primera vista disponible reemplazando la dirección', async function () {
      const enrutador = renderizarComo(ENCARGADA, '/cobros');

      await waitFor(function () {
        expect(enrutador.state.location.pathname).toBe('/cobros/facturas');
      });
      expect(enrutador.state.historyAction).toBe('REPLACE');
      expect(enlace('Facturas por cobrar')).toHaveAttribute('aria-current', 'page');
      expect(screen.getByRole('heading', { level: 2, name: 'Facturas por cobrar' })).toBeVisible();
    });

    it('un enlace antiguo con filtros del historial abre el historial con esos filtros', async function () {
      const enrutador = renderizarComo(ENCARGADA, '/cobros?desde=2026-11-01');

      await waitFor(function () {
        expect(enrutador.state.location.pathname).toBe('/cobros/cuadres');
      });
      expect(enrutador.state.location.search).toBe('?desde=2026-11-01');
      await waitFor(function () {
        expect(cuadres).toHaveBeenCalledWith({ desde: '2026-11-01', pagina: 1 });
      });
    });

    it('una vista inexistente muestra la página no encontrada', async function () {
      renderizarComo(ENCARGADA, '/cobros/otra');

      expect(await screen.findByRole('heading', { level: 1 })).not.toHaveTextContent('Cobros');
      expect(
        Object.values(llamadas()).every(function (total) {
          return total === 0;
        }),
      ).toBe(true);
    });
  });

  describe('cambiar de vista', function () {
    it('cada opción muestra una sola sección, marca la activa y consulta solo sus datos', async function () {
      const usuario = userEvent.setup();
      const enrutador = renderizarComo(ENCARGADA, '/cobros/facturas');
      await screen.findByText('No hay facturas por cobrar');
      expect(llamadas()).toEqual({
        facturas: 1,
        transferencias: 0,
        transferenciasRevision: 0,
        efectivo: 0,
        efectivoRevision: 0,
        cuadres: 0,
      });

      await usuario.click(enlace('Transferencias pendientes'));

      expect(
        await screen.findByText('No hay transferencias pendientes de confirmar'),
      ).toBeInTheDocument();
      expect(enrutador.state.location.pathname).toBe('/cobros/transferencias');
      expect(enlace('Transferencias pendientes')).toHaveAttribute('aria-current', 'page');
      expect(enlace('Facturas por cobrar')).not.toHaveAttribute('aria-current');
      expect(
        screen.getAllByRole('heading', { level: 2 }).map(function (titulo) {
          return titulo.textContent;
        }),
      ).toEqual(['Transferencias pendientes']);
      expect(llamadas()).toMatchObject({ transferencias: 1, efectivo: 0, cuadres: 0 });

      await usuario.click(enlace('Historial de cuadres'));

      expect(await screen.findByText('Todavía no hay cuadres registrados')).toBeInTheDocument();
      expect(llamadas()).toMatchObject({ cuadres: 1, efectivo: 0, efectivoRevision: 0 });
    });

    it('Atrás vuelve a la vista anterior', async function () {
      const usuario = userEvent.setup();
      const enrutador = renderizarComo(ENCARGADA, '/cobros/facturas');
      await screen.findByText('No hay facturas por cobrar');
      await usuario.click(enlace('Efectivo pendiente de cuadre'));
      await screen.findByText('No hay efectivo pendiente de cuadre');

      await act(async function () {
        await enrutador.navigate(-1);
      });

      expect(enrutador.state.location.pathname).toBe('/cobros/facturas');
      expect(await screen.findByText('No hay facturas por cobrar')).toBeInTheDocument();
      expect(enlace('Facturas por cobrar')).toHaveAttribute('aria-current', 'page');
    });

    it('los enlaces del submenú no arrastran los filtros de otra vista', async function () {
      renderizarComo(ENCARGADA, '/cobros/cuadres?desde=2026-11-01');
      await screen.findByText('No hay cuadres con estos filtros');

      expect(enlace('Facturas por cobrar')).toHaveAttribute('href', '/cobros/facturas');
      expect(enlace('Historial de cuadres')).toHaveAttribute('href', '/cobros/cuadres');
    });
  });

  describe('estructura responsive', function () {
    it('la página usa todo el ancho y el submenú se desplaza dentro de sí con áreas táctiles de 48 px', async function () {
      renderizarComo(ENCARGADA, '/cobros/facturas');
      await screen.findByText('No hay facturas por cobrar');

      expect(
        screen.getByRole('heading', { level: 1, name: 'Cobros' }).parentElement?.parentElement,
      ).toHaveClass('@container/cobros', 'w-full', 'min-w-0');
      const menu = submenu();
      expect(menu).toHaveClass('min-w-0');
      expect(within(menu as HTMLElement).getByRole('list')).toHaveClass('flex', 'overflow-x-auto');
      for (const opcion of within(menu as HTMLElement).getAllByRole('link')) {
        expect(opcion).toHaveClass('min-h-12', 'whitespace-nowrap');
        expect(opcion.closest('li')).toHaveClass('shrink-0');
      }
    });

    it.each([
      ['/cobros/facturas', 'Facturas por cobrar'],
      ['/cobros/transferencias', 'Transferencias pendientes'],
      ['/cobros/efectivo', 'Efectivo pendiente de cuadre'],
      ['/cobros/cuadres', 'Historial de cuadres'],
    ])('la sección de %s es un contenedor propio para sus columnas', async function (ruta, nombre) {
      renderizarComo(DESARROLLADOR, ruta);

      const region = await screen.findByRole('region', { name: nombre });
      expect(region).toHaveClass('@container', 'min-w-0');
    });

    it('el historial pone sus filtros en fila cuando hay espacio', async function () {
      renderizarComo(ENCARGADA, '/cobros/cuadres');
      await screen.findByText('Todavía no hay cuadres registrados');

      expect(screen.getByRole('group', { name: 'Filtros del historial' })).toHaveClass(
        'flex',
        'flex-col',
        '@3xl:flex-row',
      );
    });
  });
});
