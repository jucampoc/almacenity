import type {
  CuadreRegistrado,
  PaginaCuadres,
  PerfilUsuario,
  ResumenCuadre,
  UsuarioSesion,
} from '@almacenity/tipos';
import { PERMISOS_POR_ROL } from '@almacenity/tipos';
import { QueryClient } from '@tanstack/react-query';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ErrorApi } from '../../api/cliente';
import {
  clavesFinanzas,
  listarCuadres,
  listarEfectivoEnRevision,
  listarFacturasPorCobrar,
  listarRepartidoresConCuadres,
  listarTransferenciasEnRevision,
  listarTransferenciasPendientes,
  obtenerEfectivoPendiente,
  registrarCuadre,
} from '../../api/finanzas';
import { renderizarComo } from '../../pruebas/catalogo';
import { formatearFechaHora } from '../../utilidades/fechas';
import { formatearPesos } from '../../utilidades/formato';

vi.mock('../../api/finanzas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/finanzas')>();
  return {
    ...original,
    listarCuadres: vi.fn(),
    listarFacturasPorCobrar: vi.fn(),
    listarTransferenciasPendientes: vi.fn(),
    obtenerEfectivoPendiente: vi.fn(),
    registrarCuadre: vi.fn(),
    listarRepartidoresConCuadres: vi.fn(),
    listarTransferenciasEnRevision: vi.fn(),
    listarEfectivoEnRevision: vi.fn(),
  };
});

const cuadresSimulado = vi.mocked(listarCuadres);
const facturasSimulado = vi.mocked(listarFacturasPorCobrar);
const transferenciasSimulado = vi.mocked(listarTransferenciasPendientes);
const efectivoSimulado = vi.mocked(obtenerEfectivoPendiente);
const registrarSimulado = vi.mocked(registrarCuadre);

const DISTRIBUIDOR: UsuarioSesion = { id: 4, nombre: 'Distribuidor', rol: 'distribuidor' };
const ENCARGADA: UsuarioSesion = { id: 2, nombre: 'Encargada', rol: 'encargada' };
const DUENO: UsuarioSesion = { id: 1, nombre: 'Dueño', rol: 'dueno' };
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

function crearCuadre(cambios: Partial<ResumenCuadre> = {}): ResumenCuadre {
  return {
    id: 12,
    fecha: '2026-11-18T18:05:00.000Z',
    repartidor: { id: 4, nombre: 'Carlos Repartidor' },
    recibidoPor: { id: 2, nombre: 'Laura Encargada' },
    montoEsperado: 15000.3,
    montoEntregado: 14999.8,
    diferencia: -0.5,
    cantidadPagos: 2,
    ...cambios,
  };
}

function paginaCuadres(
  cuadres: ResumenCuadre[],
  cambios: Partial<PaginaCuadres> = {},
): PaginaCuadres {
  return { cuadres, total: cuadres.length, pagina: 1, porPagina: 20, totalPaginas: 1, ...cambios };
}

function normalizar(texto: string | null): string {
  return (texto ?? '').replace(/\s+/g, ' ');
}

function dato(etiqueta: string, valor: string): string {
  return `${etiqueta}${normalizar(valor)}`;
}

function seccion(nombre: string) {
  return screen.getByRole('region', { name: nombre });
}

function tarjeta(id: number) {
  return screen.findByRole('listitem', { name: `Cuadre #${id}` });
}

function titulos() {
  return screen.getAllByRole('heading', { level: 2 }).map(function (titulo) {
    return titulo.textContent;
  });
}

describe('PaginaCobros: historial de cuadres', function () {
  beforeEach(function () {
    vi.mocked(listarTransferenciasEnRevision).mockReset();
    vi.mocked(listarTransferenciasEnRevision).mockResolvedValue({ pagos: [] });
    vi.mocked(listarEfectivoEnRevision).mockReset();
    vi.mocked(listarEfectivoEnRevision).mockResolvedValue({ pagos: [] });
    vi.mocked(listarRepartidoresConCuadres).mockReset();
    vi.mocked(listarRepartidoresConCuadres).mockResolvedValue([]);
    cuadresSimulado.mockReset();
    facturasSimulado.mockReset();
    transferenciasSimulado.mockReset();
    efectivoSimulado.mockReset();
    registrarSimulado.mockReset();
    cuadresSimulado.mockResolvedValue(paginaCuadres([crearCuadre()]));
    facturasSimulado.mockResolvedValue({
      facturas: [],
      total: 0,
      pagina: 1,
      porPagina: 20,
      totalPaginas: 0,
      resumen: { totalPorCobrar: 0, antiguedadPromedioDias: null },
    });
    transferenciasSimulado.mockResolvedValue({
      transferencias: [],
      total: 0,
      pagina: 1,
      porPagina: 20,
      totalPaginas: 0,
    });
    efectivoSimulado.mockResolvedValue({ repartidores: [] });
  });

  afterEach(function () {
    vi.restoreAllMocks();
  });

  describe('permisos', function () {
    it.each([
      ['con solo cuadres.registrar', SOLO_CUADRES],
      ['la encargada', ENCARGADA],
      ['el dueño', DUENO],
    ])(
      '%s ve solo el historial en su vista y no consulta las demás',
      async function (_caso, usuario) {
        renderizarComo(usuario, '/cobros/cuadres');

        expect(await tarjeta(12)).toBeInTheDocument();
        expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
        expect(titulos()).toEqual(['Historial de cuadres']);
        expect(cuadresSimulado).toHaveBeenCalledWith({ pagina: 1 });
        expect(facturasSimulado).not.toHaveBeenCalled();
        expect(transferenciasSimulado).not.toHaveBeenCalled();
        expect(efectivoSimulado).not.toHaveBeenCalled();
      },
    );

    it.each([
      ['el distribuidor', DISTRIBUIDOR],
      ['una encargada sin cuadres.registrar', ENCARGADA_SIN_CUADRES],
    ])(
      '%s que entra directo termina en /sin-permiso sin consultar',
      async function (_caso, usuario) {
        const enrutador = renderizarComo(usuario, '/cobros/cuadres');

        await waitFor(function () {
          expect(enrutador.state.location.pathname).toBe('/sin-permiso');
        });
        expect(cuadresSimulado).not.toHaveBeenCalled();
      },
    );
  });

  describe('contenido', function () {
    it('muestra fecha y hora, repartidor, quién recibió, montos, diferencia y pagos', async function () {
      renderizarComo(SOLO_CUADRES, '/cobros/cuadres');

      const cuadre = await tarjeta(12);
      expect(screen.getByText('1 cuadre')).toBeInTheDocument();
      expect(
        within(cuadre).getByRole('heading', { name: 'Carlos Repartidor' }),
      ).toBeInTheDocument();
      const texto = normalizar(cuadre.textContent);
      expect(texto).toContain(normalizar(formatearFechaHora('2026-11-18T18:05:00.000Z')));
      expect(texto).toContain('Registró el cuadreLaura Encargada');
      expect(texto).toContain(dato('Monto esperado', formatearPesos(15000.3)));
      expect(texto).toContain(dato('Monto entregado', formatearPesos(14999.8)));
      expect(texto).toContain(dato('Diferencia', `Faltante de ${formatearPesos(0.5)}`));
      expect(texto).toContain('Pagos2');
      expect(texto).not.toMatch(/teléfono|dirección|costo|saldo/i);
      expect(
        within(cuadre)
          .getAllByRole('button')
          .map(function (boton) {
            return boton.getAttribute('aria-label');
          }),
      ).toEqual(['Ver detalle del cuadre #12']);
    });

    it.each([
      ['un sobrante', 200.1, `Sobrante de ${formatearPesos(200.1)}`],
      ['sin diferencia', 0, 'Sin diferencia'],
    ])('describe %s', async function (_caso, diferencia, esperado) {
      cuadresSimulado.mockResolvedValue(paginaCuadres([crearCuadre({ diferencia })]));
      renderizarComo(SOLO_CUADRES, '/cobros/cuadres');

      expect(normalizar((await tarjeta(12)).textContent)).toContain(dato('Diferencia', esperado));
    });

    it('lista los cuadres en el orden de la api', async function () {
      cuadresSimulado.mockResolvedValue(
        paginaCuadres([crearCuadre({ id: 20 }), crearCuadre({ id: 7, cantidadPagos: 0 })]),
      );
      renderizarComo(SOLO_CUADRES, '/cobros/cuadres');

      await tarjeta(20);
      expect(screen.getByText('2 cuadres')).toBeInTheDocument();
      expect(
        within(screen.getByRole('list', { name: 'Historial de cuadres' }))
          .getAllByRole('listitem')
          .map(function (item) {
            return item.getAttribute('aria-label');
          }),
      ).toEqual(['Cuadre #20', 'Cuadre #7']);
      expect(normalizar((await tarjeta(7)).textContent)).toContain('Pagos0');
    });
  });

  describe('estados', function () {
    it('muestra la carga mientras consulta', async function () {
      cuadresSimulado.mockReturnValue(new Promise(function () {}));
      renderizarComo(SOLO_CUADRES, '/cobros/cuadres');

      expect(await within(seccion('Historial de cuadres')).findByRole('status')).toHaveTextContent(
        'Cargando historial de cuadres…',
      );
    });

    it('muestra el vacío sin Cargar más', async function () {
      cuadresSimulado.mockResolvedValue(paginaCuadres([]));
      renderizarComo(SOLO_CUADRES, '/cobros/cuadres');

      expect(await screen.findByText('Todavía no hay cuadres registrados')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Cargar más' })).not.toBeInTheDocument();
    });

    it('si falla la consulta inicial muestra el error y Reintentar solo vuelve a consultar el historial', async function () {
      const usuario = userEvent.setup();
      cuadresSimulado
        .mockRejectedValueOnce(new ErrorApi(500, ['Falló el historial']))
        .mockResolvedValueOnce(paginaCuadres([crearCuadre()]));
      renderizarComo(SOLO_CUADRES, '/cobros/cuadres');

      const alerta = await within(seccion('Historial de cuadres')).findByRole('alert');
      expect(alerta).toHaveTextContent('Falló el historial');

      await usuario.click(within(alerta).getByRole('button', { name: 'Reintentar' }));

      expect(await tarjeta(12)).toBeInTheDocument();
      expect(cuadresSimulado).toHaveBeenCalledTimes(2);
      expect(efectivoSimulado).not.toHaveBeenCalled();
    });
  });

  describe('independencia', function () {
    it('un error en efectivo no afecta la vista del historial', async function () {
      const usuario = userEvent.setup();
      efectivoSimulado.mockRejectedValue(new ErrorApi(500, ['Falló el efectivo']));
      renderizarComo(ENCARGADA, '/cobros/efectivo');
      expect(await screen.findByRole('alert')).toHaveTextContent('Falló el efectivo');

      await usuario.click(
        within(screen.getByRole('navigation', { name: 'Secciones de cobros' })).getByRole('link', {
          name: 'Historial de cuadres',
        }),
      );

      expect(await tarjeta(12)).toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(cuadresSimulado).toHaveBeenCalledTimes(1);
    });

    it('registrar un cuadre en su vista actualiza el historial al abrirlo', async function () {
      const usuario = userEvent.setup();
      const invalidar = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
      efectivoSimulado.mockResolvedValue({
        repartidores: [
          {
            repartidor: { id: 4, nombre: 'Carlos Repartidor' },
            montoEsperado: 1000,
            cantidadPagos: 1,
            pagos: [
              {
                id: 70,
                monto: 1000,
                fecha: '2026-11-18T14:00:00.000Z',
                factura: { numero: 31 },
                pedido: { numero: 57 },
                cliente: { nombre: 'Tienda La Esquina' },
              },
            ],
          },
        ],
      });
      const registrado: CuadreRegistrado = {
        id: 30,
        fecha: '2026-11-18T19:00:00.000Z',
        repartidor: { id: 4, nombre: 'Carlos Repartidor' },
        montoEsperado: 1000,
        montoEntregado: 1000,
        diferencia: 0,
        cantidadPagos: 1,
        facturas: [{ numero: 31, saldo: 0, estado: 'pagada' }],
      };
      registrarSimulado.mockResolvedValue(registrado);
      renderizarComo(SOLO_CUADRES, '/cobros/cuadres');
      await tarjeta(12);
      cuadresSimulado.mockResolvedValue(
        paginaCuadres([crearCuadre({ id: 30, diferencia: 0 }), crearCuadre()]),
      );
      const submenu = screen.getByRole('navigation', { name: 'Secciones de cobros' });
      await usuario.click(
        within(submenu).getByRole('link', { name: 'Efectivo pendiente de cuadre' }),
      );

      await usuario.click(
        await screen.findByRole('button', { name: 'Registrar cuadre de Carlos Repartidor' }),
      );
      await usuario.type(screen.getByLabelText('Monto entregado'), '1000');
      await usuario.click(screen.getByRole('button', { name: 'Continuar' }));
      await usuario.click(screen.getByRole('button', { name: 'Sí, registrar cuadre' }));
      expect(await screen.findByRole('status')).toHaveTextContent(
        'Cuadre de Carlos Repartidor registrado',
      );
      await usuario.click(within(submenu).getByRole('link', { name: 'Historial de cuadres' }));

      expect(await tarjeta(30)).toBeInTheDocument();
      expect(
        invalidar.mock.calls.map(function ([filtro]) {
          return filtro?.queryKey;
        }),
      ).toContainEqual(clavesFinanzas.cuadres);
      await waitFor(function () {
        expect(cuadresSimulado).toHaveBeenCalledTimes(2);
      });
    });
  });

  describe('paginación', function () {
    const PRIMERA = paginaCuadres([crearCuadre({ id: 9 })], { total: 2, totalPaginas: 2 });
    const SEGUNDA = paginaCuadres([crearCuadre({ id: 8 })], {
      total: 2,
      pagina: 2,
      totalPaginas: 2,
    });

    it('Cargar más agrega la página siguiente y desaparece al llegar al final', async function () {
      const usuario = userEvent.setup();
      cuadresSimulado.mockResolvedValueOnce(PRIMERA).mockResolvedValueOnce(SEGUNDA);
      renderizarComo(SOLO_CUADRES, '/cobros/cuadres');
      await tarjeta(9);
      const boton = screen.getByRole('button', { name: 'Cargar más' });
      expect(boton.className).toContain('min-h-12');

      await usuario.click(boton);

      expect(await tarjeta(8)).toBeInTheDocument();
      expect(screen.getByRole('listitem', { name: 'Cuadre #9' })).toBeInTheDocument();
      expect(cuadresSimulado).toHaveBeenLastCalledWith({ pagina: 2 });
      expect(screen.queryByRole('button', { name: 'Cargar más' })).not.toBeInTheDocument();
    });

    it('si falla la página siguiente conserva los cuadres anteriores y reintenta solo esa página', async function () {
      const usuario = userEvent.setup();
      cuadresSimulado
        .mockResolvedValueOnce(PRIMERA)
        .mockRejectedValueOnce(new ErrorApi(500, ['Falló la página']))
        .mockResolvedValueOnce(SEGUNDA);
      renderizarComo(SOLO_CUADRES, '/cobros/cuadres');
      await tarjeta(9);

      await usuario.click(screen.getByRole('button', { name: 'Cargar más' }));

      const alerta = await within(seccion('Historial de cuadres')).findByRole('alert');
      expect(alerta).toHaveTextContent('Falló la página');
      expect(screen.getByRole('listitem', { name: 'Cuadre #9' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Cargar más' })).not.toBeInTheDocument();

      await usuario.click(within(alerta).getByRole('button', { name: 'Reintentar' }));

      expect(await tarjeta(8)).toBeInTheDocument();
      expect(screen.getByRole('listitem', { name: 'Cuadre #9' })).toBeInTheDocument();
      expect(within(seccion('Historial de cuadres')).queryByRole('alert')).not.toBeInTheDocument();
      expect(cuadresSimulado).toHaveBeenCalledTimes(3);
      expect(cuadresSimulado).toHaveBeenLastCalledWith({ pagina: 2 });
    });
  });
});
