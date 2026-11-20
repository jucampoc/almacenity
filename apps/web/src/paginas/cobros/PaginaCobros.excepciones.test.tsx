import type {
  ExcepcionPago,
  PaginaExcepcionesPago,
  PerfilUsuario,
  UsuarioSesion,
} from '@almacenity/tipos';
import { PERMISOS_POR_ROL } from '@almacenity/tipos';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ErrorApi } from '../../api/cliente';
import { listarExcepcionesPago, listarFacturasPorCobrar } from '../../api/finanzas';
import { renderizarComo } from '../../pruebas/catalogo';
import { formatearFechaHora } from '../../utilidades/fechas';
import { formatearPesos } from '../../utilidades/formato';

vi.mock('../../api/finanzas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/finanzas')>();
  return { ...original, listarExcepcionesPago: vi.fn(), listarFacturasPorCobrar: vi.fn() };
});

const listarSimulado = vi.mocked(listarExcepcionesPago);
const facturasSimulado = vi.mocked(listarFacturasPorCobrar);

const ENCARGADA: UsuarioSesion = { id: 2, nombre: 'Laura', rol: 'encargada' };
const DUENO: UsuarioSesion = { id: 1, nombre: 'Mario', rol: 'dueno' };
const DESARROLLADOR: UsuarioSesion = { id: 9, nombre: 'Desarrollo', rol: 'desarrollador' };
const DISTRIBUIDOR: UsuarioSesion = { id: 4, nombre: 'Carlos', rol: 'distribuidor' };
const ENCARGADA_SIN_PERMISO: PerfilUsuario = {
  ...ENCARGADA,
  permisos: PERMISOS_POR_ROL.encargada.filter(function (permiso) {
    return permiso !== 'pagos.resolver_anulados';
  }),
};
const EMPACADOR_CON_PERMISO: PerfilUsuario = {
  id: 3,
  nombre: 'Empacador',
  rol: 'empacador',
  permisos: [...PERMISOS_POR_ROL.empacador, 'pagos.resolver_anulados'],
};

function crearExcepcion(cambios: Partial<ExcepcionPago> = {}): ExcepcionPago {
  return {
    id: 7,
    version: 1,
    estado: 'abierta',
    custodia: 'persona',
    custodio: { id: 2, nombre: 'Laura Gómez' },
    resultado: null,
    abiertaEn: '2026-11-18T15:30:00.000Z',
    abiertaPor: { id: 1, nombre: 'Mario Ruiz' },
    cargaInicial: false,
    cerradaEn: null,
    cerradaPor: null,
    pago: {
      id: 70,
      monto: 15000.5,
      medio: 'efectivo',
      fecha: '2026-11-17T10:00:00.000Z',
      recibidoPor: { id: 4, nombre: 'Carlos Pérez' },
      estado: 'pendiente',
    },
    factura: { numero: 31 },
    pedido: { numero: 57 },
    cliente: { nombre: 'Tienda La Esquina' },
    accionesDisponibles: ['entregar_a_bodega', 'devolver_al_cliente'],
    ...cambios,
  };
}

function pagina(
  excepciones: ExcepcionPago[],
  cambios: Partial<PaginaExcepcionesPago> = {},
): PaginaExcepcionesPago {
  return {
    excepciones,
    total: excepciones.length,
    pagina: 1,
    porPagina: 10,
    totalPaginas: excepciones.length > 0 ? 1 : 0,
    ...cambios,
  };
}

function normalizar(texto: string | null): string {
  return (texto ?? '').replace(/\s+/g, ' ');
}

function lista() {
  return screen.getByRole('list', { name: 'Excepciones de pagos' });
}

function facturasVisibles() {
  return within(lista())
    .getAllByRole('listitem')
    .map(function (elemento) {
      return Number(/#(\d+)$/.exec(elemento.getAttribute('aria-label') ?? '')?.[1]);
    });
}

describe('PaginaCobros: excepciones de pagos', function () {
  beforeEach(function () {
    listarSimulado.mockReset();
    listarSimulado.mockResolvedValue(pagina([crearExcepcion()]));
    facturasSimulado.mockReset();
    facturasSimulado.mockResolvedValue({
      facturas: [],
      total: 0,
      pagina: 1,
      porPagina: 20,
      totalPaginas: 0,
      resumen: { totalPorCobrar: 0, antiguedadPromedioDias: null },
    });
  });

  describe('permisos', function () {
    it.each([
      ['la encargada', ENCARGADA],
      ['el dueño', DUENO],
      ['el desarrollador', DESARROLLADOR],
      ['quien tiene el permiso concedido', EMPACADOR_CON_PERMISO],
    ])('%s ve la vista y consulta la primera página de 10', async function (_caso, usuario) {
      renderizarComo(usuario, '/cobros/excepciones');

      expect(await screen.findByRole('list', { name: 'Excepciones de pagos' })).toBeInTheDocument();
      expect(listarSimulado).toHaveBeenCalledTimes(1);
      expect(listarSimulado).toHaveBeenCalledWith({ pagina: 1, porPagina: 10 });
    });

    it.each([
      ['el repartidor', DISTRIBUIDOR],
      ['una encargada sin pagos.resolver_anulados', ENCARGADA_SIN_PERMISO],
    ])(
      '%s no ve la opción ni consulta la api, y entrar directo termina en /sin-permiso',
      async function (_caso, usuario) {
        const enrutador = renderizarComo(usuario, '/cobros/excepciones');

        await waitFor(function () {
          expect(enrutador.state.location.pathname).toBe('/sin-permiso');
        });
        expect(listarSimulado).not.toHaveBeenCalled();
      },
    );

    it('quien solo tiene pagos.resolver_anulados entra a /cobros y llega a esta vista', async function () {
      const enrutador = renderizarComo(EMPACADOR_CON_PERMISO, '/cobros');

      await waitFor(function () {
        expect(enrutador.state.location.pathname).toBe('/cobros/excepciones');
      });
      expect(await screen.findByRole('list', { name: 'Excepciones de pagos' })).toBeInTheDocument();
      expect(facturasSimulado).not.toHaveBeenCalled();
    });

    it('sin el permiso, el submenú de cobros no ofrece la vista', async function () {
      renderizarComo(ENCARGADA_SIN_PERMISO, '/cobros/facturas');

      const submenu = await screen.findByRole('navigation', { name: 'Secciones de cobros' });
      expect(
        within(submenu).queryByRole('link', { name: 'Excepciones de pagos' }),
      ).not.toBeInTheDocument();
      expect(listarSimulado).not.toHaveBeenCalled();
    });

    it('con el permiso, el submenú la ofrece y al elegirla la marca activa y consulta', async function () {
      const usuario = userEvent.setup();
      renderizarComo(ENCARGADA, '/cobros/facturas');
      const submenu = await screen.findByRole('navigation', { name: 'Secciones de cobros' });
      expect(listarSimulado).not.toHaveBeenCalled();

      await usuario.click(within(submenu).getByRole('link', { name: 'Excepciones de pagos' }));

      expect(await screen.findByRole('list', { name: 'Excepciones de pagos' })).toBeInTheDocument();
      expect(within(submenu).getByRole('link', { name: 'Excepciones de pagos' })).toHaveAttribute(
        'aria-current',
        'page',
      );
      expect(listarSimulado).toHaveBeenCalledTimes(1);
    });
  });

  describe('contenido', function () {
    it('muestra factura, pedido, cliente, monto, medio, estado, quién recibió, custodia y apertura, sin acciones', async function () {
      renderizarComo(ENCARGADA, '/cobros/excepciones');

      const tarjeta = await screen.findByRole('listitem', {
        name: 'Excepción del pago de la factura #31',
      });
      expect(
        within(tarjeta).getByRole('heading', { name: 'Factura #31 · Pedido #57' }),
      ).toBeInTheDocument();
      const texto = normalizar(tarjeta.textContent);
      expect(texto).toContain('Tienda La Esquina');
      expect(texto).toContain('Abierta');
      expect(texto).toContain(`Efectivo${normalizar(formatearPesos(15000.5))}`);
      expect(texto).toContain('Recibido porCarlos Pérez');
      expect(texto).toContain('CustodiaCon Laura Gómez');
      expect(texto).toContain(
        `Abierta${normalizar(formatearFechaHora('2026-11-18T15:30:00.000Z'))}`,
      );
      expect(screen.getByText('1 excepción')).toBeInTheDocument();
      expect(
        within(tarjeta)
          .getAllByRole('button')
          .map(function (boton) {
            return boton.getAttribute('aria-label');
          }),
      ).toEqual(['Ver detalle de la excepción #7']);
      expect(within(tarjeta).queryByRole('link')).not.toBeInTheDocument();
    });

    it.each([
      [{ custodia: 'sin_verificar' as const, custodio: null }, 'CustodiaSin verificar'],
      [{ custodia: 'banco' as const, custodio: null }, 'CustodiaEn el banco'],
    ])('describe la custodia %o', async function (cambios, esperado) {
      listarSimulado.mockResolvedValue(pagina([crearExcepcion(cambios)]));
      renderizarComo(ENCARGADA, '/cobros/excepciones');

      const tarjeta = await screen.findByRole('listitem', {
        name: 'Excepción del pago de la factura #31',
      });
      expect(normalizar(tarjeta.textContent)).toContain(esperado);
    });

    it('una excepción cerrada muestra su resultado', async function () {
      listarSimulado.mockResolvedValue(
        pagina([
          crearExcepcion({
            estado: 'cerrada',
            resultado: 'devuelta',
            pago: { ...crearExcepcion().pago, medio: 'transferencia' },
          }),
        ]),
      );
      renderizarComo(ENCARGADA, '/cobros/excepciones');

      const tarjeta = await screen.findByRole('listitem', {
        name: 'Excepción del pago de la factura #31',
      });
      expect(tarjeta).toHaveTextContent('Cerrada: Devuelta al cliente');
      expect(tarjeta).toHaveTextContent('Transferencia');
    });
  });

  describe('estados', function () {
    it('muestra la carga mientras consulta', async function () {
      listarSimulado.mockReturnValue(new Promise(function () {}));
      renderizarComo(ENCARGADA, '/cobros/excepciones');

      expect(await screen.findByRole('status')).toHaveTextContent('Cargando excepciones de pagos…');
    });

    it('muestra el vacío sin paginación', async function () {
      listarSimulado.mockResolvedValue(pagina([]));
      renderizarComo(ENCARGADA, '/cobros/excepciones');

      expect(await screen.findByText('No hay excepciones de pagos')).toBeInTheDocument();
      expect(
        screen.queryByRole('navigation', { name: 'Páginas de excepciones de pagos' }),
      ).not.toBeInTheDocument();
    });

    it('si falla muestra el error y Reintentar vuelve a consultar', async function () {
      const usuario = userEvent.setup();
      listarSimulado
        .mockRejectedValueOnce(new ErrorApi(500, ['Falló la consulta']))
        .mockResolvedValueOnce(pagina([crearExcepcion()]));
      renderizarComo(ENCARGADA, '/cobros/excepciones');

      expect(await screen.findByRole('alert')).toHaveTextContent('Falló la consulta');
      await usuario.click(screen.getByRole('button', { name: 'Reintentar' }));

      expect(await screen.findByRole('list', { name: 'Excepciones de pagos' })).toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(listarSimulado).toHaveBeenCalledTimes(2);
    });
  });

  describe('paginación', function () {
    function excepcionesDesde(desde: number, cantidad: number) {
      return Array.from({ length: cantidad }, function (_valor, indice) {
        return crearExcepcion({ id: desde + indice, factura: { numero: desde + indice } });
      });
    }

    const PRIMERA = excepcionesDesde(1, 10);
    const SEGUNDA = excepcionesDesde(11, 10);
    const TERCERA = excepcionesDesde(21, 3);

    function servirPaginas() {
      listarSimulado.mockImplementation(function (filtro = {}) {
        const numero = filtro.pagina ?? 1;
        return Promise.resolve(
          pagina([PRIMERA, SEGUNDA, TERCERA][numero - 1] ?? [], {
            total: 23,
            pagina: numero,
            totalPaginas: 3,
          }),
        );
      });
    }

    function paginacion() {
      return screen.getByRole('navigation', { name: 'Páginas de excepciones de pagos' });
    }

    it('nunca muestra más de 10 excepciones aunque la respuesta traiga más', async function () {
      listarSimulado.mockResolvedValue(
        pagina(excepcionesDesde(1, 12), { total: 12, totalPaginas: 2 }),
      );
      renderizarComo(ENCARGADA, '/cobros/excepciones');

      await screen.findByRole('list', { name: 'Excepciones de pagos' });
      expect(within(lista()).getAllByRole('listitem')).toHaveLength(10);
      expect(screen.getByText('12 excepciones')).toBeInTheDocument();
    });

    it('avanza y retrocede con la página en la dirección y deshabilita los extremos', async function () {
      const usuario = userEvent.setup();
      servirPaginas();
      const enrutador = renderizarComo(ENCARGADA, '/cobros/excepciones');
      await screen.findByRole('list', { name: 'Excepciones de pagos' });

      expect(paginacion()).toHaveTextContent('Página 1 de 3');
      expect(within(paginacion()).getByRole('button', { name: 'Página anterior' })).toBeDisabled();
      expect(facturasVisibles()).toEqual(
        PRIMERA.map(function (excepcion) {
          return excepcion.factura.numero;
        }),
      );

      await usuario.click(within(paginacion()).getByRole('button', { name: 'Página siguiente' }));
      await waitFor(function () {
        expect(facturasVisibles()[0]).toBe(11);
      });
      expect(enrutador.state.location.search).toBe('?pagina=2');
      expect(listarSimulado).toHaveBeenLastCalledWith({ pagina: 2, porPagina: 10 });

      await usuario.click(within(paginacion()).getByRole('button', { name: 'Página siguiente' }));
      await waitFor(function () {
        expect(facturasVisibles()).toEqual([21, 22, 23]);
      });
      expect(within(paginacion()).getByRole('button', { name: 'Página siguiente' })).toBeDisabled();

      await usuario.click(within(paginacion()).getByRole('button', { name: 'Página anterior' }));
      await waitFor(function () {
        expect(facturasVisibles()[0]).toBe(11);
      });
    });

    it('mientras carga la página siguiente conserva la actual visible y ocupada', async function () {
      const usuario = userEvent.setup();
      servirPaginas();
      renderizarComo(ENCARGADA, '/cobros/excepciones');
      await screen.findByRole('list', { name: 'Excepciones de pagos' });
      listarSimulado.mockReturnValueOnce(new Promise(function () {}));

      await usuario.click(within(paginacion()).getByRole('button', { name: 'Página siguiente' }));

      expect(lista()).toHaveAttribute('aria-busy', 'true');
      expect(facturasVisibles()[0]).toBe(1);
      expect(screen.queryByText('Cargando excepciones de pagos…')).not.toBeInTheDocument();
    });

    it('con una sola página oculta los controles', async function () {
      renderizarComo(ENCARGADA, '/cobros/excepciones');

      await screen.findByRole('list', { name: 'Excepciones de pagos' });
      expect(
        screen.queryByRole('navigation', { name: 'Páginas de excepciones de pagos' }),
      ).not.toBeInTheDocument();
    });

    it('una página fuera de rango pasa a la última disponible', async function () {
      servirPaginas();

      const enrutador = renderizarComo(ENCARGADA, '/cobros/excepciones?pagina=9');

      await waitFor(function () {
        expect(enrutador.state.location.search).toBe('?pagina=3');
      });
      await waitFor(function () {
        expect(facturasVisibles()).toEqual([21, 22, 23]);
      });
    });
  });

  describe('estructura responsive', function () {
    it('la sección es un contenedor propio y reparte las tarjetas en columnas según su ancho', async function () {
      renderizarComo(ENCARGADA, '/cobros/excepciones');

      await screen.findByRole('list', { name: 'Excepciones de pagos' });
      expect(screen.getByRole('region', { name: 'Excepciones de pagos' })).toHaveClass(
        '@container',
        'min-w-0',
      );
      expect(lista()).toHaveClass('grid', '@3xl:grid-cols-2', '@6xl:grid-cols-3');
      expect(within(lista()).getAllByRole('listitem')[0]).toHaveClass('min-w-0');
    });
  });
});
