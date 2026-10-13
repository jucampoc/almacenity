import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ErrorApi } from '../../api/cliente';
import { listarMisPedidos } from '../../api/ventas';
import { renderizarComo } from '../../pruebas/catalogo';
import { CLIENTE, crearPaginaPedidos, crearResumen } from '../../pruebas/pedidos';
import { formatearFecha } from '../../utilidades/fechas';
import { formatearPesos } from '../../utilidades/formato';

vi.mock('../../api/ventas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/ventas')>();
  return { ...original, listarMisPedidos: vi.fn() };
});

const listarSimulado = vi.mocked(listarMisPedidos);
const EN_REVISION = crearResumen({ numero: 8, unidades: 3, lineas: 2, total: 41800 });
const ENTREGADO = crearResumen({
  numero: 5,
  estado: 'entregado',
  fecha: '2026-10-10T15:00:00.000Z',
  unidades: 1,
  lineas: 1,
  total: 9900,
});

function normalizar(texto: string | null): string {
  return (texto ?? '').replace(/\s/g, ' ');
}

function tarjeta(numero: number) {
  return screen.getByRole('link', { name: new RegExp(`^Pedido N\\.º ${numero},`) });
}

describe('PaginaMisPedidos', function () {
  beforeEach(function () {
    listarSimulado.mockReset();
    listarSimulado.mockResolvedValue(crearPaginaPedidos([EN_REVISION, ENTREGADO]));
  });

  it('muestra cada pedido con estado, fecha, unidades, productos y total, y enlaza al detalle', async function () {
    renderizarComo(CLIENTE, '/mis-pedidos');

    const primera = await screen.findByRole('link', { name: /^Pedido N\.º 8,/ });

    expect(document.title).toBe('Mis pedidos · Almacenity');
    expect(listarSimulado).toHaveBeenCalledWith({ estado: undefined, pagina: 1 });
    expect(primera).toHaveAttribute('href', '/mis-pedidos/8');
    expect(primera).toHaveAccessibleName(`Pedido N.º 8, En revisión, ${formatearPesos(41800)}`);
    const texto = normalizar(primera.textContent);
    expect(texto).toContain('Pedido N.º 8');
    expect(texto).toContain('En revisión');
    expect(texto).toContain(normalizar(formatearFecha(EN_REVISION.fecha)));
    expect(texto).toContain('3 unidades · 2 productos');
    expect(texto).toContain(normalizar(formatearPesos(41800)));
    expect(normalizar(tarjeta(5).textContent)).toContain('1 unidad · 1 producto');
    expect(within(tarjeta(5)).getByText('Entregado')).toBeInTheDocument();
  });

  it('el filtro por estado se refleja en la URL y en la consulta', async function () {
    const usuario = userEvent.setup();
    const enrutador = renderizarComo(CLIENTE, '/mis-pedidos');
    await screen.findByRole('link', { name: /^Pedido N\.º 8,/ });
    const filtros = screen.getByRole('group', { name: 'Filtrar por estado' });

    expect(within(filtros).getAllByRole('button')[0]).toHaveTextContent('Todos');
    expect(within(filtros).getByRole('button', { name: 'Todos' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    listarSimulado.mockResolvedValue(crearPaginaPedidos([ENTREGADO]));
    await usuario.click(within(filtros).getByRole('button', { name: 'Entregado' }));

    expect(enrutador.state.location.search).toBe('?estado=entregado');
    await waitFor(function () {
      expect(listarSimulado).toHaveBeenLastCalledWith({ estado: 'entregado', pagina: 1 });
    });
    expect(within(filtros).getByRole('button', { name: 'Entregado' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await usuario.click(within(filtros).getByRole('button', { name: 'Todos' }));
    expect(enrutador.state.location.search).toBe('');
  });

  it('al abrir con un estado en la URL lo aplica', async function () {
    renderizarComo(CLIENTE, '/mis-pedidos?estado=en_reparto');

    await screen.findByRole('link', { name: /^Pedido N\.º 8,/ });

    expect(listarSimulado).toHaveBeenCalledWith({ estado: 'en_reparto', pagina: 1 });
    expect(screen.getByRole('button', { name: 'En camino' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('un estado inválido en la URL se ignora', async function () {
    renderizarComo(CLIENTE, '/mis-pedidos?estado=perdido');

    await screen.findByRole('link', { name: /^Pedido N\.º 8,/ });

    expect(listarSimulado).toHaveBeenCalledWith({ estado: undefined, pagina: 1 });
  });

  it('"Cargar más" trae la siguiente página', async function () {
    const usuario = userEvent.setup();
    listarSimulado.mockImplementation(function (filtro) {
      return Promise.resolve(
        filtro.pagina === 2
          ? crearPaginaPedidos([ENTREGADO], { pagina: 2, total: 2, porPagina: 1, totalPaginas: 2 })
          : crearPaginaPedidos([EN_REVISION], { total: 2, porPagina: 1, totalPaginas: 2 }),
      );
    });
    renderizarComo(CLIENTE, '/mis-pedidos');
    await screen.findByRole('link', { name: /^Pedido N\.º 8,/ });

    await usuario.click(screen.getByRole('button', { name: 'Cargar más' }));

    expect(await screen.findByRole('link', { name: /^Pedido N\.º 5,/ })).toBeInTheDocument();
    expect(listarSimulado).toHaveBeenLastCalledWith({ estado: undefined, pagina: 2 });
    expect(tarjeta(8)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cargar más' })).not.toBeInTheDocument();
  });

  it('sin pedidos muestra el vacío con enlace al catálogo', async function () {
    listarSimulado.mockResolvedValue(crearPaginaPedidos([]));
    renderizarComo(CLIENTE, '/mis-pedidos');

    expect(await screen.findByText('Aún no tienes pedidos')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver el catálogo' })).toHaveAttribute(
      'href',
      '/catalogo',
    );
  });

  it('con filtro y sin pedidos ofrece ver todos', async function () {
    const usuario = userEvent.setup();
    listarSimulado.mockResolvedValue(crearPaginaPedidos([]));
    const enrutador = renderizarComo(CLIENTE, '/mis-pedidos?estado=cancelado');

    expect(await screen.findByText('No tienes pedidos en este estado')).toBeInTheDocument();
    expect(screen.queryByText('Aún no tienes pedidos')).not.toBeInTheDocument();

    await usuario.click(screen.getByRole('button', { name: 'Ver todos mis pedidos' }));

    expect(enrutador.state.location.search).toBe('');
  });

  it('un error muestra el mensaje y permite reintentar', async function () {
    const usuario = userEvent.setup();
    listarSimulado.mockRejectedValueOnce(
      new ErrorApi(503, ['No se pudo conectar con el servidor']),
    );
    renderizarComo(CLIENTE, '/mis-pedidos');

    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent('No se pudo conectar con el servidor');

    await usuario.click(within(alerta).getByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByRole('link', { name: /^Pedido N\.º 8,/ })).toBeInTheDocument();
  });
});
