import type {
  LineaPedidoPorEmpacar,
  PaginaPedidosPorEmpacar,
  PedidoPorEmpacar,
} from '@almacenity/tipos';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ErrorApi } from '../../api/cliente';
import { listarPedidosPorEmpacar } from '../../api/ventas';
import { renderizarComo } from '../../pruebas/catalogo';
import { formatearFecha } from '../../utilidades/fechas';

vi.mock('../../api/ventas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/ventas')>();
  return { ...original, listarPedidosPorEmpacar: vi.fn() };
});

const listarSimulado = vi.mocked(listarPedidosPorEmpacar);
const EMPACADOR = { id: 3, nombre: 'Empacador', rol: 'empacador' as const };

function crearLinea(cambios: Partial<LineaPedidoPorEmpacar> = {}): LineaPedidoPorEmpacar {
  return {
    varianteId: 10,
    codigo: 'P-007',
    nombre: 'Toalla de baño',
    variante: 'Azul',
    codigoVariante: 'T-AZ',
    cantidad: 3,
    ubicacion: { id: 1, cuarto: 'Cuarto 2', caja: 'Caja 1' },
    ...cambios,
  };
}

function crearPedido(cambios: Partial<PedidoPorEmpacar> = {}): PedidoPorEmpacar {
  return {
    numero: 15,
    fecha: '2026-11-01T15:00:00.000Z',
    cliente: { id: 4, nombre: 'Tienda La Esquina' },
    nota: null,
    lineas: [crearLinea()],
    ...cambios,
  };
}

function crearPagina(
  pedidos: PedidoPorEmpacar[],
  cambios: Partial<PaginaPedidosPorEmpacar> = {},
): PaginaPedidosPorEmpacar {
  return { pedidos, total: pedidos.length, pagina: 1, porPagina: 20, totalPaginas: 1, ...cambios };
}

function normalizar(texto: string | null): string {
  return (texto ?? '').replace(/\s/g, ' ');
}

function tarjeta(numero: number) {
  return screen.findByRole('listitem', { name: `Pedido #${numero}` });
}

describe('PaginaEmpaque', function () {
  beforeEach(function () {
    listarSimulado.mockReset();
  });

  it('muestra número, fecha, cliente, indicaciones y cada línea con su ubicación', async function () {
    listarSimulado.mockResolvedValue(
      crearPagina([
        crearPedido({
          nota: 'Empacar en dos cajas',
          lineas: [
            crearLinea(),
            crearLinea({
              varianteId: 11,
              codigo: 'P-001',
              nombre: 'Escoba plástica',
              variante: null,
              codigoVariante: null,
              cantidad: 1,
              ubicacion: null,
            }),
          ],
        }),
      ]),
    );

    renderizarComo(EMPACADOR, '/empaque');

    const pedido = await tarjeta(15);
    expect(document.title).toBe('Por empacar · Almacenity');
    expect(screen.getByRole('heading', { level: 1, name: 'Por empacar' })).toBeInTheDocument();
    expect(screen.getByText('1 pedido por empacar')).toBeInTheDocument();
    expect(listarSimulado).toHaveBeenCalledWith({ pagina: 1 });
    const texto = normalizar(pedido.textContent);
    expect(texto).toContain('Pedido #15');
    expect(texto).toContain(normalizar(formatearFecha('2026-11-01T15:00:00.000Z')));
    expect(texto).toContain('Tienda La Esquina');
    expect(texto).toContain('Indicaciones: Empacar en dos cajas');
    const [primera, segunda] = within(
      within(pedido).getByRole('list', { name: 'Productos del pedido #15' }),
    ).getAllByRole('listitem');
    const textoPrimera = normalizar(primera.textContent);
    expect(textoPrimera).toContain('3 ×');
    expect(textoPrimera).toContain('Toalla de baño');
    expect(textoPrimera).toContain('Azul');
    expect(textoPrimera).toContain('P-007 · T-AZ');
    expect(textoPrimera).toContain('Cuarto 2 · Caja 1');
    const textoSegunda = normalizar(segunda.textContent);
    expect(textoSegunda).toContain('1 ×');
    expect(textoSegunda).toContain('Escoba plástica');
    expect(textoSegunda).toContain('P-001');
    expect(textoSegunda).not.toContain('P-001 ·');
    expect(textoSegunda).toContain('Sin ubicación');
  });

  it('no muestra indicaciones si el pedido no tiene nota', async function () {
    listarSimulado.mockResolvedValue(crearPagina([crearPedido()]));

    renderizarComo(EMPACADOR, '/empaque');

    await tarjeta(15);
    expect(screen.queryByText(/Indicaciones/)).not.toBeInTheDocument();
  });

  it('no ofrece marcar como empacado', async function () {
    listarSimulado.mockResolvedValue(crearPagina([crearPedido()]));

    renderizarComo(EMPACADOR, '/empaque');

    await tarjeta(15);
    expect(screen.queryByRole('button', { name: /empacad|empacar/i })).not.toBeInTheDocument();
  });

  it('muestra el estado de carga mientras consulta', function () {
    listarSimulado.mockReturnValue(
      new Promise(function () {
        return undefined;
      }),
    );

    renderizarComo(EMPACADOR, '/empaque');

    expect(screen.getByRole('status')).toHaveTextContent('Cargando pedidos por empacar…');
  });

  it('muestra la lista vacía', async function () {
    listarSimulado.mockResolvedValue(crearPagina([]));

    renderizarComo(EMPACADOR, '/empaque');

    expect(await screen.findByText('No hay pedidos por empacar')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cargar más' })).not.toBeInTheDocument();
  });

  it('muestra el error y Reintentar vuelve a consultar', async function () {
    const usuario = userEvent.setup();
    listarSimulado.mockRejectedValueOnce(new ErrorApi(500, ['Falló la consulta']));
    listarSimulado.mockResolvedValue(crearPagina([crearPedido()]));

    renderizarComo(EMPACADOR, '/empaque');

    expect(await screen.findByRole('alert')).toHaveTextContent('Falló la consulta');
    await usuario.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(await tarjeta(15)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  describe('paginación', function () {
    const PRIMERA = crearPagina([crearPedido({ numero: 1 })], { total: 2, totalPaginas: 2 });
    const SEGUNDA = crearPagina([crearPedido({ numero: 2 })], {
      total: 2,
      pagina: 2,
      totalPaginas: 2,
    });

    it('Cargar más agrega la página siguiente y desaparece al llegar al final', async function () {
      const usuario = userEvent.setup();
      listarSimulado.mockResolvedValueOnce(PRIMERA).mockResolvedValueOnce(SEGUNDA);
      renderizarComo(EMPACADOR, '/empaque');
      await tarjeta(1);
      expect(screen.getByText('2 pedidos por empacar')).toBeInTheDocument();

      await usuario.click(screen.getByRole('button', { name: 'Cargar más' }));

      expect(await tarjeta(2)).toBeInTheDocument();
      expect(screen.getByRole('listitem', { name: 'Pedido #1' })).toBeInTheDocument();
      expect(listarSimulado).toHaveBeenLastCalledWith({ pagina: 2 });
      expect(screen.queryByRole('button', { name: 'Cargar más' })).not.toBeInTheDocument();
    });

    it('con una sola página no ofrece Cargar más', async function () {
      listarSimulado.mockResolvedValue(crearPagina([crearPedido()]));

      renderizarComo(EMPACADOR, '/empaque');

      await tarjeta(15);
      expect(screen.queryByRole('button', { name: 'Cargar más' })).not.toBeInTheDocument();
    });

    it('si falla la página siguiente conserva la lista y reintenta solo esa página', async function () {
      const usuario = userEvent.setup();
      listarSimulado
        .mockResolvedValueOnce(PRIMERA)
        .mockRejectedValueOnce(new ErrorApi(500, ['Falló la página']))
        .mockResolvedValueOnce(SEGUNDA);
      renderizarComo(EMPACADOR, '/empaque');
      await tarjeta(1);

      await usuario.click(screen.getByRole('button', { name: 'Cargar más' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('Falló la página');
      expect(screen.getByRole('listitem', { name: 'Pedido #1' })).toBeInTheDocument();

      await usuario.click(screen.getByRole('button', { name: 'Reintentar' }));

      expect(await tarjeta(2)).toBeInTheDocument();
      await waitFor(function () {
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      });
      expect(listarSimulado).toHaveBeenCalledTimes(3);
      expect(listarSimulado).toHaveBeenLastCalledWith({ pagina: 2 });
    });
  });

  it('sin empaque.gestionar la ruta termina en /sin-permiso', async function () {
    const enrutador = renderizarComo({ id: 2, nombre: 'Encargada', rol: 'encargada' }, '/empaque');

    await waitFor(function () {
      expect(enrutador.state.location.pathname).toBe('/sin-permiso');
    });
    expect(listarSimulado).not.toHaveBeenCalled();
  });
});
