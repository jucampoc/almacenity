import type { PaginaFacturas as Pagina, ResumenFacturaListado } from '@almacenity/tipos';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ErrorApi } from '../../api/cliente';
import { listarFacturas } from '../../api/ventas';
import { renderizarComo } from '../../pruebas/catalogo';
import { formatearFecha } from '../../utilidades/fechas';
import { formatearPesos } from '../../utilidades/formato';

vi.mock('../../api/ventas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/ventas')>();
  return { ...original, listarFacturas: vi.fn() };
});

const listarSimulado = vi.mocked(listarFacturas);
const ENCARGADA = { id: 2, nombre: 'Encargada', rol: 'encargada' as const };

function crearFactura(cambios: Partial<ResumenFacturaListado> = {}): ResumenFacturaListado {
  return {
    numero: 8,
    fecha: '2026-11-01T15:00:00.000Z',
    formaPago: 'financiado',
    plazoDias: 30,
    fechaVencimiento: '2026-12-01T15:00:00.000Z',
    total: 61800,
    saldo: 50000,
    estado: 'pendiente',
    cliente: { id: 4, nombre: 'Tienda La Esquina' },
    pedido: { numero: 15 },
    ...cambios,
  };
}

function crearPagina(facturas: ResumenFacturaListado[], cambios: Partial<Pagina> = {}): Pagina {
  return {
    facturas,
    total: facturas.length,
    pagina: 1,
    porPagina: 20,
    totalPaginas: 1,
    ...cambios,
  };
}

function normalizar(texto: string | null): string {
  return (texto ?? '').replace(/\s/g, ' ');
}

function tarjeta(numero: number) {
  return screen.findByRole('listitem', { name: `Factura #${numero}` });
}

describe('PaginaFacturas', function () {
  beforeEach(function () {
    listarSimulado.mockReset();
  });

  it('muestra número, fecha, vencimiento, cliente, pedido, estado, total y saldo', async function () {
    listarSimulado.mockResolvedValue(crearPagina([crearFactura()]));

    renderizarComo(ENCARGADA, '/facturas');

    const factura = await tarjeta(8);
    expect(document.title).toBe('Facturas · Almacenity');
    expect(screen.getByRole('heading', { level: 1, name: 'Facturas' })).toBeInTheDocument();
    expect(screen.getByText('1 factura')).toBeInTheDocument();
    expect(listarSimulado).toHaveBeenCalledWith({ pagina: 1 });
    const texto = normalizar(factura.textContent);
    expect(texto).toContain('Factura #8');
    expect(texto).toContain('Tienda La Esquina');
    expect(texto).toContain('Pedido #15');
    expect(texto).toContain(`Fecha${normalizar(formatearFecha('2026-11-01T15:00:00.000Z'))}`);
    expect(texto).toContain(`Vencimiento${normalizar(formatearFecha('2026-12-01T15:00:00.000Z'))}`);
    expect(texto).toContain(`Total${normalizar(formatearPesos(61800))}`);
    expect(texto).toContain(`Saldo${normalizar(formatearPesos(50000))}`);
    expect(within(factura).getByText('Pendiente')).toBeInTheDocument();
  });

  it('una factura sin vencimiento indica que no aplica', async function () {
    listarSimulado.mockResolvedValue(
      crearPagina([crearFactura({ fechaVencimiento: null, plazoDias: null })]),
    );

    renderizarComo(ENCARGADA, '/facturas');

    expect(normalizar((await tarjeta(8)).textContent)).toContain('VencimientoNo aplica');
  });

  it.each([
    ['pendiente', 'Pendiente'],
    ['pagada', 'Pagada'],
    ['anulada', 'Anulada'],
  ] as const)('muestra el estado %s como %s', async function (estado, etiqueta) {
    listarSimulado.mockResolvedValue(crearPagina([crearFactura({ estado })]));

    renderizarComo(ENCARGADA, '/facturas');

    expect(within(await tarjeta(8)).getByText(etiqueta)).toBeInTheDocument();
  });

  it('no ofrece filtros ni acciones', async function () {
    listarSimulado.mockResolvedValue(crearPagina([crearFactura()]));

    renderizarComo(ENCARGADA, '/facturas');

    const factura = await tarjeta(8);
    expect(within(factura).queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('muestra el estado de carga mientras consulta', function () {
    listarSimulado.mockReturnValue(
      new Promise(function () {
        return undefined;
      }),
    );

    renderizarComo(ENCARGADA, '/facturas');

    expect(screen.getByRole('status')).toHaveTextContent('Cargando facturas…');
  });

  it('muestra la lista vacía', async function () {
    listarSimulado.mockResolvedValue(crearPagina([]));

    renderizarComo(ENCARGADA, '/facturas');

    expect(await screen.findByText('Aún no hay facturas')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cargar más' })).not.toBeInTheDocument();
  });

  it('muestra el error y Reintentar vuelve a consultar', async function () {
    const usuario = userEvent.setup();
    listarSimulado.mockRejectedValueOnce(new ErrorApi(500, ['Falló la consulta']));
    listarSimulado.mockResolvedValue(crearPagina([crearFactura()]));

    renderizarComo(ENCARGADA, '/facturas');

    expect(await screen.findByRole('alert')).toHaveTextContent('Falló la consulta');
    await usuario.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(await tarjeta(8)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  describe('paginación', function () {
    const PRIMERA = crearPagina([crearFactura({ numero: 9 })], { total: 2, totalPaginas: 2 });
    const SEGUNDA = crearPagina([crearFactura({ numero: 8 })], {
      total: 2,
      pagina: 2,
      totalPaginas: 2,
    });

    it('Cargar más agrega la página siguiente y desaparece al llegar al final', async function () {
      const usuario = userEvent.setup();
      listarSimulado.mockResolvedValueOnce(PRIMERA).mockResolvedValueOnce(SEGUNDA);
      renderizarComo(ENCARGADA, '/facturas');
      await tarjeta(9);
      expect(screen.getByText('2 facturas')).toBeInTheDocument();

      await usuario.click(screen.getByRole('button', { name: 'Cargar más' }));

      expect(await tarjeta(8)).toBeInTheDocument();
      expect(screen.getByRole('listitem', { name: 'Factura #9' })).toBeInTheDocument();
      expect(listarSimulado).toHaveBeenLastCalledWith({ pagina: 2 });
      expect(screen.queryByRole('button', { name: 'Cargar más' })).not.toBeInTheDocument();
    });

    it('si falla la página siguiente conserva la lista y reintenta solo esa página', async function () {
      const usuario = userEvent.setup();
      listarSimulado
        .mockResolvedValueOnce(PRIMERA)
        .mockRejectedValueOnce(new ErrorApi(500, ['Falló la página']))
        .mockResolvedValueOnce(SEGUNDA);
      renderizarComo(ENCARGADA, '/facturas');
      await tarjeta(9);

      await usuario.click(screen.getByRole('button', { name: 'Cargar más' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('Falló la página');
      expect(screen.getByRole('listitem', { name: 'Factura #9' })).toBeInTheDocument();

      await usuario.click(screen.getByRole('button', { name: 'Reintentar' }));

      expect(await tarjeta(8)).toBeInTheDocument();
      expect(listarSimulado).toHaveBeenCalledTimes(3);
      expect(listarSimulado).toHaveBeenLastCalledWith({ pagina: 2 });
    });
  });

  describe('ruta', function () {
    it.each([
      ['la encargada', ENCARGADA],
      ['el dueño', { id: 1, nombre: 'Dueño', rol: 'dueno' as const }],
      ['el desarrollador', { id: 7, nombre: 'Desarrollador', rol: 'desarrollador' as const }],
      [
        'un empacador con facturas.ver concedido',
        {
          id: 3,
          nombre: 'Empacador',
          rol: 'empacador' as const,
          permisos: ['facturas.ver' as const],
        },
      ],
    ])('%s abre la página', async function (_caso, usuario) {
      listarSimulado.mockResolvedValue(crearPagina([crearFactura()]));

      const enrutador = renderizarComo(usuario, '/facturas');

      expect(await tarjeta(8)).toBeInTheDocument();
      expect(enrutador.state.location.pathname).toBe('/facturas');
    });

    it.each([
      ['el empacador', { id: 3, nombre: 'Empacador', rol: 'empacador' as const }],
      ['el distribuidor', { id: 4, nombre: 'Distribuidor', rol: 'distribuidor' as const }],
      ['el cliente', { id: 5, nombre: 'Cliente', rol: 'cliente' as const }],
      [
        'quien solo tiene facturas.emitir',
        {
          id: 6,
          nombre: 'Usuario',
          rol: 'empacador' as const,
          permisos: ['facturas.emitir' as const],
        },
      ],
    ])('%s termina en /sin-permiso sin consultar', async function (_caso, usuario) {
      const enrutador = renderizarComo(usuario, '/facturas');

      await waitFor(function () {
        expect(enrutador.state.location.pathname).toBe('/sin-permiso');
      });
      expect(listarSimulado).not.toHaveBeenCalled();
    });
  });
});
