import type { PerfilUsuario, UsuarioSesion } from '@almacenity/tipos';
import { PERMISOS_POR_ROL } from '@almacenity/tipos';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  listarExcepcionesPago,
  listarFacturasPorCobrar,
  listarHistorialCobros,
  listarTransferenciasEnRevision,
} from '../../api/finanzas';
import { renderizarComo } from '../../pruebas/catalogo';

vi.mock('../../api/finanzas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/finanzas')>();
  return {
    ...original,
    listarFacturasPorCobrar: vi.fn(),
    listarExcepcionesPago: vi.fn(),
    listarHistorialCobros: vi.fn(),
    listarTransferenciasEnRevision: vi.fn(),
  };
});

const facturas = vi.mocked(listarFacturasPorCobrar);
const historial = vi.mocked(listarHistorialCobros);
const transferenciasRevision = vi.mocked(listarTransferenciasEnRevision);
const excepciones = vi.mocked(listarExcepcionesPago);

const TODAS = ['Facturas por cobrar', 'Historial de cobros', 'Excepciones de pagos'];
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

const SOLO_EXCEPCIONES: PerfilUsuario = {
  id: 7,
  nombre: 'Empacador',
  rol: 'empacador',
  permisos: [...PERMISOS_POR_ROL.empacador, 'pagos.resolver_anulados'],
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
    historial: historial.mock.calls.length,
    transferenciasRevision: transferenciasRevision.mock.calls.length,
    excepciones: excepciones.mock.calls.length,
  };
}

function consultasDeCuadres() {
  return vi.mocked(globalThis.fetch).mock.calls.filter(function ([recurso]) {
    return String(recurso instanceof Request ? recurso.url : recurso).includes('/finanzas/cuadres');
  });
}

describe('PaginaCobros: vistas y submenú', function () {
  beforeEach(function () {
    vi.spyOn(globalThis, 'fetch').mockImplementation(function () {
      return new Promise(function () {});
    });
    for (const simulado of [facturas, historial, transferenciasRevision, excepciones]) {
      simulado.mockReset();
    }
    excepciones.mockResolvedValue({ excepciones: [], ...PAGINA_VACIA });
    facturas.mockResolvedValue({
      facturas: [],
      ...PAGINA_VACIA,
      resumen: { totalPorCobrar: 0, antiguedadPromedioDias: null },
    });
    historial.mockResolvedValue({ pagos: [], ...PAGINA_VACIA });
    transferenciasRevision.mockResolvedValue({ pagos: [] });
  });

  afterEach(function () {
    vi.restoreAllMocks();
  });

  describe('opciones por rol', function () {
    it.each([
      ['la encargada', ENCARGADA, TODAS],
      ['el dueño', DUENO, TODAS],
      ['el desarrollador', DESARROLLADOR, TODAS],
      ['el distribuidor', DISTRIBUIDOR, ['Facturas por cobrar', 'Historial de cobros']],
    ])('%s ve solo las vistas que permite su rol', async function (_caso, usuario, esperadas) {
      renderizarComo(usuario, '/cobros');

      await waitFor(function () {
        expect(opciones()).toEqual(esperadas);
      });
    });

    it.each([
      ['con solo pagos.confirmar', SOLO_CONFIRMA, '/cobros/historial', 'historial'],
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
          return clave !== consultada;
        });
        expect(
          otras.every(function ([, total]) {
            return total === 0;
          }),
        ).toBe(true);
      },
    );

    it.each([
      ['sin ningún permiso de cobros', EMPACADOR],
      ['con solo cuadres.registrar', SOLO_CUADRES],
    ] as const)(
      '%s, la entrada termina en /sin-permiso sin consultar ni mostrar enlaces',
      async function (_caso, usuario) {
        for (const entrada of ['/cobros', '/cobros/efectivo', '/cobros/cuadres']) {
          const enrutador = renderizarComo(usuario, entrada);

          await waitFor(function () {
            expect(enrutador.state.location.pathname).toBe('/sin-permiso');
          });
          expect(screen.queryByRole('link', { name: 'Cobros' })).not.toBeInTheDocument();
          expect(submenu()).not.toBeInTheDocument();
          expect(
            Object.values(llamadas()).every(function (total) {
              return total === 0;
            }),
          ).toBe(true);
          expect(consultasDeCuadres()).toEqual([]);
          cleanup();
        }
      },
    );

    it.each([
      ['con solo pagos.resolver_anulados', SOLO_EXCEPCIONES, '/cobros/excepciones'],
    ] as const)(
      '%s, la página principal lleva a su bandeja sin consultar facturas',
      async function (_caso, usuario, ruta) {
        for (const entrada of ['/cobros', '/cobros/facturas']) {
          const enrutador = renderizarComo(usuario, entrada);

          await waitFor(function () {
            expect(enrutador.state.location.pathname).toBe(ruta);
          });
          expect(facturas).not.toHaveBeenCalled();
          cleanup();
        }
      },
    );

    it('con solo pagos.confirmar el historial abre en transferencias pendientes, sin opción de ver todos', async function () {
      renderizarComo(SOLO_CONFIRMA, '/cobros/historial');

      expect(
        await screen.findByText('Puedes consultar y confirmar las transferencias pendientes.'),
      ).toBeInTheDocument();
      await waitFor(function () {
        expect(historial).toHaveBeenCalledTimes(1);
      });
      expect(historial).toHaveBeenCalledWith({
        pagina: 1,
        porPagina: 20,
        medio: 'transferencia',
        estado: 'pendiente',
      });
      expect(screen.queryByRole('radio', { name: 'Todos los cobros' })).not.toBeInTheDocument();
      expect(await screen.findByText('No hay transferencias pendientes')).toBeInTheDocument();
    });

    it.each([
      ['/cobros/historial', SOLO_CUADRES],
      ['/cobros/excepciones', DISTRIBUIDOR],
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
    it('la dirección antigua de transferencias lleva al historial con transferencias pendientes', async function () {
      const enrutador = renderizarComo(ENCARGADA, '/cobros/transferencias');

      await waitFor(function () {
        expect(enrutador.state.location.pathname).toBe('/cobros/historial');
      });
      expect(enrutador.state.location.search).toBe('?mostrar=transferencias');
      expect(enrutador.state.historyAction).toBe('REPLACE');
      expect(await screen.findByRole('radio', { name: 'Transferencias pendientes' })).toBeChecked();
      await waitFor(function () {
        expect(historial).toHaveBeenCalledWith({
          pagina: 1,
          porPagina: 20,
          medio: 'transferencia',
          estado: 'pendiente',
        });
      });
      expect(enlace('Historial de cobros')).toHaveAttribute('aria-current', 'page');
      expect(screen.queryByRole('region', { name: 'Transferencias pendientes' })).toBeNull();
      expect(screen.queryByRole('region', { name: 'Transferencias en revisión' })).toBeNull();
      expect(llamadas()).toMatchObject({ transferenciasRevision: 0 });
    });

    it('/cobros es la página principal de facturas, sin redirigir', async function () {
      const enrutador = renderizarComo(ENCARGADA, '/cobros');

      expect(
        await screen.findByRole('heading', { level: 2, name: 'Facturas por cobrar' }),
      ).toBeVisible();
      expect(enrutador.state.location.pathname).toBe('/cobros');
      expect(enrutador.state.historyAction).toBe('POP');
      expect(enlace('Facturas por cobrar')).toHaveAttribute('aria-current', 'page');
      expect(enlace('Facturas por cobrar')).toHaveAttribute('href', '/cobros');
      await waitFor(function () {
        expect(facturas).toHaveBeenCalledTimes(1);
      });
    });

    it('/cobros/facturas lleva a /cobros reemplazando la dirección y conserva sus parámetros', async function () {
      const enrutador = renderizarComo(ENCARGADA, '/cobros/facturas?origen=aviso#lista');

      await waitFor(function () {
        expect(enrutador.state.location.pathname).toBe('/cobros');
      });
      expect(enrutador.state.historyAction).toBe('REPLACE');
      expect(enrutador.state.location.search).toBe('?origen=aviso');
      expect(enrutador.state.location.hash).toBe('#lista');
      expect(
        await screen.findByRole('heading', { level: 2, name: 'Facturas por cobrar' }),
      ).toBeVisible();
    });

    it.each([
      ['la encargada', ENCARGADA, '/cobros', 'Facturas por cobrar'],
      ['el distribuidor', DISTRIBUIDOR, '/cobros', 'Facturas por cobrar'],
      ['con solo pagos.confirmar', SOLO_CONFIRMA, '/cobros/historial', 'Historial de cobros'],
      ['con solo pagos.resolver_anulados', SOLO_EXCEPCIONES, '/cobros/excepciones', null],
    ] as const)(
      'las direcciones antiguas de efectivo y cuadres llevan a %s a su vista de cobros sin consultar cuadres ni conservar sus filtros',
      async function (_caso, usuario, destino, titulo) {
        for (const entrada of [
          '/cobros/efectivo',
          '/cobros/cuadres?desde=2026-11-01&hasta=2026-11-30&repartidorId=4#lista',
        ]) {
          const enrutador = renderizarComo(usuario, entrada);

          await waitFor(function () {
            expect(enrutador.state.location.pathname).toBe(destino);
          });
          expect(enrutador.state.historyAction).toBe('REPLACE');
          expect(enrutador.state.location.search).toBe('');
          expect(enrutador.state.location.hash).toBe('');
          if (titulo) {
            expect(await screen.findByRole('heading', { level: 2, name: titulo })).toBeVisible();
          }
          expect(consultasDeCuadres()).toEqual([]);
          cleanup();
        }
      },
    );

    it('los filtros antiguos de cuadres en /cobros no redirigen a otra vista ni se convierten en filtros', async function () {
      const enrutador = renderizarComo(ENCARGADA, '/cobros?desde=2026-11-01&repartidorId=4');

      expect(
        await screen.findByRole('heading', { level: 2, name: 'Facturas por cobrar' }),
      ).toBeVisible();
      expect(enrutador.state.location.pathname).toBe('/cobros');
      await waitFor(function () {
        expect(facturas).toHaveBeenCalledTimes(1);
      });
      expect(facturas.mock.calls[0][0]).not.toHaveProperty('desde');
      expect(facturas.mock.calls[0][0]).not.toHaveProperty('repartidorId');
      expect(consultasDeCuadres()).toEqual([]);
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
        historial: 0,
        transferenciasRevision: 0,
        excepciones: 0,
      });

      await usuario.click(enlace('Historial de cobros'));

      expect(await screen.findByText('Aún no hay cobros registrados')).toBeInTheDocument();
      expect(enrutador.state.location.pathname).toBe('/cobros/historial');
      expect(enlace('Historial de cobros')).toHaveAttribute('aria-current', 'page');
      expect(enlace('Facturas por cobrar')).not.toHaveAttribute('aria-current');
      expect(
        screen.getAllByRole('heading', { level: 2 }).map(function (titulo) {
          return titulo.textContent;
        }),
      ).toEqual(['Historial de cobros']);
      expect(llamadas()).toMatchObject({ historial: 1, excepciones: 0 });

      await usuario.click(enlace('Excepciones de pagos'));

      await waitFor(function () {
        expect(llamadas()).toMatchObject({ excepciones: 1 });
      });
      expect(enrutador.state.location.pathname).toBe('/cobros/excepciones');
      expect(consultasDeCuadres()).toEqual([]);
    });

    it('Atrás vuelve a la vista anterior', async function () {
      const usuario = userEvent.setup();
      const enrutador = renderizarComo(ENCARGADA, '/cobros/facturas');
      await screen.findByText('No hay facturas por cobrar');
      await usuario.click(enlace('Historial de cobros'));
      await screen.findByText('Aún no hay cobros registrados');

      await act(async function () {
        await enrutador.navigate(-1);
      });

      expect(enrutador.state.location.pathname).toBe('/cobros');
      expect(await screen.findByText('No hay facturas por cobrar')).toBeInTheDocument();
      expect(enlace('Facturas por cobrar')).toHaveAttribute('aria-current', 'page');
    });

    it('los enlaces del submenú no arrastran los filtros de otra vista', async function () {
      renderizarComo(ENCARGADA, '/cobros/historial?mostrar=transferencias');
      await screen.findByRole('radio', { name: 'Transferencias pendientes' });

      expect(enlace('Facturas por cobrar')).toHaveAttribute('href', '/cobros');
      expect(enlace('Historial de cobros')).toHaveAttribute('href', '/cobros/historial');
      expect(enlace('Excepciones de pagos')).toHaveAttribute('href', '/cobros/excepciones');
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
      ['/cobros/historial', 'Historial de cobros'],
    ])('la sección de %s es un contenedor propio para sus columnas', async function (ruta, nombre) {
      renderizarComo(DESARROLLADOR, ruta);

      const region = await screen.findByRole('region', { name: nombre });
      expect(region).toHaveClass('@container', 'min-w-0');
    });
  });
});
