import type {
  FiltroHistorialCobros,
  PagoHistorialCobro,
  PaginaHistorialCobros,
  PerfilUsuario,
  UsuarioSesion,
} from '@almacenity/tipos';
import { PERMISOS_POR_ROL } from '@almacenity/tipos';
import { QueryClient } from '@tanstack/react-query';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ErrorApi } from '../../api/cliente';
import {
  clavesFinanzas,
  confirmarTransferencia,
  listarCuadres,
  listarHistorialCobros,
  listarRepartidoresConCuadres,
  obtenerEfectivoPendiente,
  listarEfectivoEnRevision,
} from '../../api/finanzas';
import { renderizarComo } from '../../pruebas/catalogo';
import { formatearFechaHora } from '../../utilidades/fechas';

vi.mock('../../api/finanzas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/finanzas')>();
  return {
    ...original,
    listarHistorialCobros: vi.fn(),
    confirmarTransferencia: vi.fn(),
    listarCuadres: vi.fn(),
    listarRepartidoresConCuadres: vi.fn(),
    obtenerEfectivoPendiente: vi.fn(),
    listarEfectivoEnRevision: vi.fn(),
  };
});

const historialSimulado = vi.mocked(listarHistorialCobros);
const confirmarSimulado = vi.mocked(confirmarTransferencia);
const RUTA = '/cobros/historial';
const DISTRIBUIDOR: UsuarioSesion = { id: 4, nombre: 'Distribuidor', rol: 'distribuidor' };
const ENCARGADA: UsuarioSesion = { id: 2, nombre: 'Encargada', rol: 'encargada' };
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

function crearPago(id: number, cambios: Partial<PagoHistorialCobro> = {}): PagoHistorialCobro {
  return {
    id,
    monto: 12345.67,
    medio: 'transferencia',
    fecha: '2026-11-18T16:30:00.000Z',
    nota: null,
    estado: 'pendiente',
    factura: { numero: 31 },
    pedido: { numero: 57 },
    cliente: { id: 4, nombre: 'Tienda La Esquina' },
    recibidoPor: { id: 7, nombre: 'Repartidor Uno' },
    ...cambios,
  };
}

function crearPagina(
  pagos: PagoHistorialCobro[],
  pagina = 1,
  totalPaginas = 1,
  total = pagos.length,
): PaginaHistorialCobros {
  return { pagos, total, pagina, porPagina: 20, totalPaginas };
}

function normalizar(texto: string | null): string {
  return (texto ?? '').replace(/\s+/g, ' ').trim();
}

function campoBusqueda() {
  return screen.getByLabelText('Buscar por cliente o teléfono');
}

function tarjetas() {
  return within(screen.getByRole('list', { name: 'Historial de cobros' })).getAllByRole('listitem');
}

function filtros(): FiltroHistorialCobros[] {
  return historialSimulado.mock.calls.map(function ([filtro]) {
    return filtro ?? {};
  });
}

describe('PaginaCobros: historial de cobros', function () {
  beforeEach(function () {
    historialSimulado.mockReset();
    historialSimulado.mockResolvedValue(crearPagina([crearPago(1)]));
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
    vi.mocked(obtenerEfectivoPendiente).mockReset();
    vi.mocked(obtenerEfectivoPendiente).mockResolvedValue({ repartidores: [] });
    vi.mocked(listarEfectivoEnRevision).mockReset();
    vi.mocked(listarEfectivoEnRevision).mockResolvedValue({ pagos: [] });
  });

  describe('acceso', function () {
    it('aparece en el submenú, distinto del historial de cuadres, y abre su página', async function () {
      const usuario = userEvent.setup();
      const enrutador = renderizarComo(ENCARGADA, '/cobros/cuadres');
      const submenu = await screen.findByRole('navigation', { name: 'Secciones de cobros' });
      expect(within(submenu).getByRole('link', { name: 'Historial de cuadres' })).toBeVisible();

      await usuario.click(within(submenu).getByRole('link', { name: 'Historial de cobros' }));

      expect(
        await screen.findByRole('heading', { level: 2, name: 'Historial de cobros' }),
      ).toBeVisible();
      expect(enrutador.state.location.pathname).toBe(RUTA);
      expect(within(submenu).getByRole('link', { name: 'Historial de cobros' })).toHaveAttribute(
        'aria-current',
        'page',
      );
    });

    it('sin cobros.registrar ni cobros.ver_todos no la ofrece ni consulta el historial', async function () {
      const enrutador = renderizarComo(SOLO_CUADRES, RUTA);

      await waitFor(function () {
        expect(enrutador.state.location.pathname).toBe('/sin-permiso');
      });
      expect(historialSimulado).not.toHaveBeenCalled();

      renderizarComo(SOLO_CUADRES, '/cobros/cuadres');
      const submenu = await screen.findByRole('navigation', { name: 'Secciones de cobros' });
      expect(
        within(submenu).queryByRole('link', { name: 'Historial de cobros' }),
      ).not.toBeInTheDocument();
      expect(historialSimulado).not.toHaveBeenCalled();
    });
  });

  describe('contenido', function () {
    it('muestra cada pago con los datos y el estado que devuelve el servidor', async function () {
      historialSimulado.mockResolvedValue(
        crearPagina([
          crearPago(3, { nota: 'Consignó desde Bancolombia' }),
          crearPago(2, {
            monto: 20000,
            medio: 'efectivo',
            estado: 'cuadrado',
            fecha: '2026-11-17T14:00:00.000Z',
            factura: { numero: 30 },
            pedido: { numero: 56 },
            cliente: { id: 5, nombre: 'Panadería Sol' },
            recibidoPor: { id: 8, nombre: 'Repartidor Dos' },
          }),
          crearPago(1, { monto: 500.5, estado: 'confirmado' }),
        ]),
      );
      renderizarComo(DISTRIBUIDOR, RUTA);

      await screen.findByRole('list', { name: 'Historial de cobros' });

      const [pendiente, cuadrado, confirmado] = tarjetas();
      expect(normalizar(pendiente.textContent)).toBe(
        normalizar(
          `$ 12.345,67PendienteTransferencia · ${formatearFechaHora('2026-11-18T16:30:00.000Z')}Tienda La EsquinaFactura #31 · Pedido #57Consignó desde BancolombiaRecibido por Repartidor Uno`,
        ),
      );
      expect(normalizar(cuadrado.textContent)).toBe(
        normalizar(
          `$ 20.000CuadradoEfectivo · ${formatearFechaHora('2026-11-17T14:00:00.000Z')}Panadería SolFactura #30 · Pedido #56Recibido por Repartidor Dos`,
        ),
      );
      expect(confirmado).toHaveTextContent('Confirmado');
      expect(pendiente).not.toHaveTextContent('Confirmado');
      expect(screen.getByText('3 cobros registrados')).toBeInTheDocument();
      expect(
        within(screen.getByRole('list', { name: 'Historial de cobros' })).queryAllByRole('button'),
      ).toEqual([]);
    });
  });

  describe('búsqueda y paginación', function () {
    it('pide 20 por página, filtra en el servidor, vuelve a la primera página y conserva la búsqueda al cargar más', async function () {
      const usuario = userEvent.setup();
      historialSimulado.mockImplementation(function (filtro) {
        if (filtro?.busqueda === 'sol') {
          return Promise.resolve(
            crearPagina(
              [
                crearPago(filtro.pagina === 2 ? 20 : 21, {
                  cliente: { id: 5, nombre: 'Panadería Sol' },
                }),
              ],
              filtro.pagina ?? 1,
              2,
              2,
            ),
          );
        }
        return Promise.resolve(
          crearPagina([crearPago(filtro?.pagina === 2 ? 2 : 1)], filtro?.pagina ?? 1, 2, 2),
        );
      });
      renderizarComo(DISTRIBUIDOR, RUTA);
      await screen.findByRole('list', { name: 'Historial de cobros' });
      expect(filtros()).toEqual([{ pagina: 1, porPagina: 20 }]);
      await usuario.click(screen.getByRole('button', { name: 'Cargar más' }));
      await waitFor(function () {
        expect(tarjetas()).toHaveLength(2);
      });

      await usuario.click(campoBusqueda());
      await usuario.paste('  sol  ');

      await waitFor(function () {
        expect(filtros().at(-1)).toEqual({ pagina: 1, porPagina: 20, busqueda: 'sol' });
      });
      await waitFor(function () {
        expect(tarjetas()).toHaveLength(1);
      });
      expect(tarjetas()[0]).toHaveTextContent('Panadería Sol');

      await usuario.click(screen.getByRole('button', { name: 'Cargar más' }));

      await waitFor(function () {
        expect(tarjetas()).toHaveLength(2);
      });
      expect(filtros().at(-1)).toEqual({ pagina: 2, porPagina: 20, busqueda: 'sol' });
      expect(campoBusqueda()).toHaveValue('  sol  ');
      expect(screen.queryByRole('button', { name: 'Cargar más' })).not.toBeInTheDocument();

      await usuario.clear(campoBusqueda());

      await waitFor(function () {
        expect(filtros().at(-1)).toEqual({ pagina: 1, porPagina: 20 });
      });
      await waitFor(function () {
        expect(tarjetas()).toHaveLength(1);
      });
    });

    it('el campo de búsqueda limita a 100 caracteres y el botón de más páginas tiene 48 px', async function () {
      historialSimulado.mockResolvedValue(crearPagina([crearPago(1)], 1, 2, 2));
      renderizarComo(DISTRIBUIDOR, RUTA);
      await screen.findByRole('list', { name: 'Historial de cobros' });

      expect(campoBusqueda()).toHaveAttribute('maxLength', '100');
      expect(campoBusqueda().className).toContain('min-h-12');
      expect(screen.getByRole('button', { name: 'Cargar más' }).className).toContain('min-h-12');
    });
  });

  describe('estados', function () {
    it('anuncia la carga y, si falla, permite reintentar', async function () {
      const usuario = userEvent.setup();
      let rechazar: (error: unknown) => void = function () {};
      historialSimulado
        .mockReturnValueOnce(
          new Promise(function (_resolver, rechazo) {
            rechazar = rechazo;
          }),
        )
        .mockResolvedValueOnce(crearPagina([crearPago(1)]));
      renderizarComo(DISTRIBUIDOR, RUTA);

      expect(await screen.findByText('Cargando historial de cobros…')).toBeInTheDocument();
      rechazar(new ErrorApi(500, ['Falló el historial']));

      expect(await screen.findByRole('alert')).toHaveTextContent('Falló el historial');
      await usuario.click(screen.getByRole('button', { name: 'Reintentar' }));

      expect(await screen.findByRole('list', { name: 'Historial de cobros' })).toBeInTheDocument();
      expect(historialSimulado).toHaveBeenCalledTimes(2);
    });

    it('distingue la lista vacía de una búsqueda sin resultados y permite limpiarla', async function () {
      const usuario = userEvent.setup();
      historialSimulado.mockResolvedValue(crearPagina([], 1, 0));
      renderizarComo(DISTRIBUIDOR, RUTA);

      expect(await screen.findByText('Aún no hay cobros registrados')).toBeInTheDocument();

      await usuario.click(campoBusqueda());
      await usuario.paste('nadie');

      expect(await screen.findByText('Ningún cobro coincide con “nadie”')).toBeInTheDocument();
      await usuario.click(screen.getByRole('button', { name: 'Limpiar búsqueda' }));

      expect(campoBusqueda()).toHaveValue('');
      expect(await screen.findByText('Aún no hay cobros registrados')).toBeInTheDocument();
    });
  });

  describe('confirmar transferencias', function () {
    const PAGOS = [
      crearPago(4, { medio: 'transferencia', estado: 'pendiente' }),
      crearPago(3, { medio: 'efectivo', estado: 'pendiente' }),
      crearPago(2, { medio: 'transferencia', estado: 'confirmado' }),
      crearPago(1, { medio: 'efectivo', estado: 'cuadrado' }),
    ];

    function accionesPorTarjeta() {
      return tarjetas().map(function (tarjeta) {
        return within(tarjeta)
          .queryAllByRole('button')
          .map(function (boton) {
            return boton.textContent;
          });
      });
    }

    beforeEach(function () {
      confirmarSimulado.mockReset();
      historialSimulado.mockResolvedValue(crearPagina(PAGOS));
    });

    afterEach(function () {
      vi.restoreAllMocks();
    });

    it('solo ofrece confirmar transferencias pendientes y solo con pagos.confirmar', async function () {
      renderizarComo(ENCARGADA, RUTA);
      await screen.findByRole('list', { name: 'Historial de cobros' });

      expect(accionesPorTarjeta()).toEqual([['Confirmar transferencia'], [], [], []]);
      expect(tarjetas()[0]).toHaveTextContent('Pendiente');
    });

    it('sin pagos.confirmar no muestra la acción aunque haya transferencias pendientes', async function () {
      renderizarComo(DISTRIBUIDOR, RUTA);
      await screen.findByRole('list', { name: 'Historial de cobros' });

      expect(accionesPorTarjeta()).toEqual([[], [], [], []]);
      expect(confirmarSimulado).not.toHaveBeenCalled();
    });

    it('confirma con la acción existente, muestra su carga y error, y actualiza el historial y las consultas relacionadas', async function () {
      const usuario = userEvent.setup();
      const invalidar = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
      let rechazar: (error: unknown) => void = function () {};
      confirmarSimulado
        .mockReturnValueOnce(
          new Promise(function (_resolver, rechazo) {
            rechazar = rechazo;
          }),
        )
        .mockResolvedValueOnce({
          pago: { id: 4, monto: 12345.67, confirmado: true },
          factura: { numero: 31, saldo: 0, estado: 'pagada' },
        });
      renderizarComo(ENCARGADA, RUTA);
      await screen.findByRole('list', { name: 'Historial de cobros' });
      const tarjeta = tarjetas()[0];

      await usuario.click(
        within(tarjeta).getByRole('button', { name: 'Confirmar transferencia de la factura #31' }),
      );
      const dialogo = within(tarjeta).getByRole('alertdialog');
      await usuario.click(within(dialogo).getByRole('button', { name: 'Sí, confirmar' }));

      expect(within(dialogo).getByRole('button', { name: 'Confirmando…' })).toBeDisabled();
      rechazar(new ErrorApi(409, ['La factura de esta transferencia está anulada']));
      expect(await within(dialogo).findByRole('alert')).toHaveTextContent(
        'La factura de esta transferencia está anulada',
      );
      historialSimulado.mockResolvedValue(
        crearPagina([
          crearPago(4, { medio: 'transferencia', estado: 'confirmado' }),
          ...PAGOS.slice(1),
        ]),
      );
      const llamadasAntes = historialSimulado.mock.calls.length;

      await usuario.click(within(dialogo).getByRole('button', { name: 'Sí, confirmar' }));

      expect(await screen.findByRole('status')).toHaveTextContent(
        'Transferencia de $ 12.345,67 confirmada en la factura #31. La factura quedó pagada.',
      );
      expect(confirmarSimulado).toHaveBeenCalledTimes(2);
      expect(confirmarSimulado).toHaveBeenLastCalledWith(4);
      const claves = invalidar.mock.calls.map(function ([filtro]) {
        return filtro?.queryKey;
      });
      expect(claves).toEqual(
        expect.arrayContaining([
          clavesFinanzas.historialCobros,
          clavesFinanzas.transferenciasPendientes,
          clavesFinanzas.facturasPorCobrar,
          clavesFinanzas.facturasCompletadas,
        ]),
      );
      await waitFor(function () {
        expect(historialSimulado.mock.calls.length).toBeGreaterThan(llamadasAntes);
      });
      await waitFor(function () {
        expect(accionesPorTarjeta()).toEqual([[], [], [], []]);
      });
      expect(tarjetas()[0]).toHaveTextContent('Confirmado');
    });
  });

  describe('acceso limitado a transferencias pendientes', function () {
    it('con solo pagos.confirmar consulta solo transferencias pendientes y puede confirmarlas', async function () {
      const usuario = userEvent.setup();
      historialSimulado.mockResolvedValue(
        crearPagina([crearPago(9, { medio: 'transferencia', estado: 'pendiente' })]),
      );
      confirmarSimulado.mockReset();
      confirmarSimulado.mockResolvedValue({
        pago: { id: 9, monto: 12345.67, confirmado: true },
        factura: { numero: 31, saldo: 1000, estado: 'pendiente' },
      });
      const enrutador = renderizarComo(SOLO_CONFIRMA, '/cobros');

      await screen.findByRole('list', { name: 'Historial de cobros' });
      expect(enrutador.state.location.pathname).toBe(RUTA);
      expect(filtros()).toEqual([
        { pagina: 1, porPagina: 20, medio: 'transferencia', estado: 'pendiente' },
      ]);
      expect(screen.queryByRole('group', { name: 'Mostrar' })).not.toBeInTheDocument();

      await usuario.click(
        within(tarjetas()[0]).getByRole('button', {
          name: 'Confirmar transferencia de la factura #31',
        }),
      );
      await usuario.click(within(tarjetas()[0]).getByRole('button', { name: 'Sí, confirmar' }));

      expect(await screen.findByRole('status')).toHaveTextContent(
        'Transferencia de $ 12.345,67 confirmada en la factura #31.',
      );
      expect(confirmarSimulado).toHaveBeenCalledWith(9);
      expect(
        filtros().every(function (filtro) {
          return filtro.medio === 'transferencia' && filtro.estado === 'pendiente';
        }),
      ).toBe(true);
    });
  });

  describe('filtro de transferencias pendientes', function () {
    function opcion(nombre: 'Todos los cobros' | 'Transferencias pendientes') {
      return within(screen.getByRole('group', { name: 'Mostrar' })).getByRole('radio', {
        name: nombre,
      });
    }

    function responderSegunFiltro() {
      historialSimulado.mockImplementation(function (filtro) {
        const pendientes = filtro?.medio === 'transferencia' && filtro.estado === 'pendiente';
        const base = pendientes ? 100 : 1;
        const pagina = filtro?.pagina ?? 1;
        return Promise.resolve(
          crearPagina(
            [
              crearPago(base + pagina, {
                medio: 'transferencia',
                estado: pendientes ? 'pendiente' : 'confirmado',
              }),
            ],
            pagina,
            2,
            2,
          ),
        );
      });
    }

    it('empieza en Todos los cobros y Transferencias pendientes consulta medio y estado en el servidor', async function () {
      const usuario = userEvent.setup();
      responderSegunFiltro();
      renderizarComo(DISTRIBUIDOR, RUTA);
      await screen.findByRole('list', { name: 'Historial de cobros' });
      expect(opcion('Todos los cobros')).toBeChecked();
      expect(opcion('Todos los cobros').closest('label')?.className).toContain('min-h-12');
      expect(filtros()).toEqual([{ pagina: 1, porPagina: 20 }]);

      await usuario.click(opcion('Transferencias pendientes'));

      await waitFor(function () {
        expect(filtros().at(-1)).toEqual({
          pagina: 1,
          porPagina: 20,
          medio: 'transferencia',
          estado: 'pendiente',
        });
      });
      expect(opcion('Transferencias pendientes')).toBeChecked();
      expect(await screen.findByText('2 transferencias pendientes')).toBeInTheDocument();
      expect(tarjetas()).toHaveLength(1);
      expect(tarjetas()[0]).toHaveTextContent('Pendiente');
    });

    it('al cambiar el filtro vuelve a la primera página, conserva la búsqueda y la mantiene al cargar más', async function () {
      const usuario = userEvent.setup();
      responderSegunFiltro();
      renderizarComo(DISTRIBUIDOR, RUTA);
      await screen.findByRole('list', { name: 'Historial de cobros' });
      await usuario.click(screen.getByRole('button', { name: 'Cargar más' }));
      await waitFor(function () {
        expect(tarjetas()).toHaveLength(2);
      });
      await usuario.click(campoBusqueda());
      await usuario.paste(' sol ');
      await waitFor(function () {
        expect(filtros().at(-1)).toEqual({ pagina: 1, porPagina: 20, busqueda: 'sol' });
      });

      await usuario.click(opcion('Transferencias pendientes'));

      await waitFor(function () {
        expect(filtros().at(-1)).toEqual({
          pagina: 1,
          porPagina: 20,
          busqueda: 'sol',
          medio: 'transferencia',
          estado: 'pendiente',
        });
      });
      await waitFor(function () {
        expect(tarjetas()).toHaveLength(1);
      });
      expect(campoBusqueda()).toHaveValue(' sol ');

      await usuario.click(screen.getByRole('button', { name: 'Cargar más' }));

      await waitFor(function () {
        expect(tarjetas()).toHaveLength(2);
      });
      expect(filtros().at(-1)).toEqual({
        pagina: 2,
        porPagina: 20,
        busqueda: 'sol',
        medio: 'transferencia',
        estado: 'pendiente',
      });

      await usuario.click(opcion('Todos los cobros'));

      await waitFor(function () {
        expect(filtros().at(-1)).toEqual({ pagina: 1, porPagina: 20, busqueda: 'sol' });
      });
      await waitFor(function () {
        expect(tarjetas()).toHaveLength(1);
      });
    });

    it('los estados vacíos corresponden al filtro elegido', async function () {
      const usuario = userEvent.setup();
      historialSimulado.mockResolvedValue(crearPagina([], 1, 0));
      renderizarComo(DISTRIBUIDOR, RUTA);
      await screen.findByText('Aún no hay cobros registrados');

      await usuario.click(opcion('Transferencias pendientes'));

      expect(await screen.findByText('No hay transferencias pendientes')).toBeInTheDocument();
      await usuario.click(campoBusqueda());
      await usuario.paste('nadie');
      expect(
        await screen.findByText('Ninguna transferencia pendiente coincide con “nadie”'),
      ).toBeInTheDocument();
    });

    it.each([
      ['con pagos.confirmar', ENCARGADA, [['Confirmar transferencia']]],
      ['sin pagos.confirmar', DISTRIBUIDOR, [[]]],
    ] as const)(
      '%s, la acción de confirmar sigue sus reglas en el filtro',
      async function (_caso, usuario, esperadas) {
        const eventos = userEvent.setup();
        historialSimulado.mockResolvedValue(
          crearPagina([crearPago(9, { medio: 'transferencia', estado: 'pendiente' })]),
        );
        renderizarComo(usuario, RUTA);
        await screen.findByRole('list', { name: 'Historial de cobros' });

        await eventos.click(opcion('Transferencias pendientes'));
        await waitFor(function () {
          expect(filtros().at(-1)).toMatchObject({ medio: 'transferencia', estado: 'pendiente' });
        });
        await screen.findByRole('list', { name: 'Historial de cobros' });

        expect(
          tarjetas().map(function (tarjeta) {
            return within(tarjeta)
              .queryAllByRole('button')
              .map(function (boton) {
                return boton.textContent;
              });
          }),
        ).toEqual(esperadas);
      },
    );
  });
});
