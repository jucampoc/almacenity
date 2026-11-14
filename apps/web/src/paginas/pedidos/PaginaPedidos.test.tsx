import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type {
  PaginaPedidosEmpleado,
  PerfilUsuario,
  ResumenPedidoEmpleado,
  UsuarioSesion,
} from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import { obtenerResumenAlertas } from '../../api/inventario';
import { listarPedidosEmpleado } from '../../api/ventas';
import { renderizarComo } from '../../pruebas/catalogo';
import { formatearFecha } from '../../utilidades/fechas';
import { formatearPesos } from '../../utilidades/formato';

vi.mock('../../api/ventas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/ventas')>();
  return { ...original, listarPedidosEmpleado: vi.fn() };
});

vi.mock('../../api/inventario', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/inventario')>();
  return { ...original, obtenerResumenAlertas: vi.fn() };
});

const listarSimulado = vi.mocked(listarPedidosEmpleado);
vi.mocked(obtenerResumenAlertas).mockResolvedValue({ total: 0, agotadas: 0 });

const ENCARGADA: UsuarioSesion = { id: 2, nombre: 'Encargada de prueba', rol: 'encargada' };
const DISTRIBUIDOR: UsuarioSesion = {
  id: 4,
  nombre: 'Distribuidor de prueba',
  rol: 'distribuidor',
};
const SIN_CONSULTA: PerfilUsuario = {
  ...DISTRIBUIDOR,
  permisos: ['pedidos.crear_por_cliente', 'pedidos.gestionar_propios'],
};

function crearResumen(cambios: Partial<ResumenPedidoEmpleado> = {}): ResumenPedidoEmpleado {
  return {
    numero: 15,
    fecha: '2026-11-01T15:00:00.000Z',
    estado: 'facturado',
    total: 41800,
    unidades: 3,
    lineas: 2,
    cliente: { id: 4, nombre: 'Tienda La Esquina' },
    ...cambios,
  };
}

function crearPagina(
  pedidos: ResumenPedidoEmpleado[],
  cambios: Partial<PaginaPedidosEmpleado> = {},
): PaginaPedidosEmpleado {
  return {
    pedidos,
    total: pedidos.length,
    pagina: 1,
    porPagina: 20,
    totalPaginas: pedidos.length > 0 ? 1 : 0,
    ...cambios,
  };
}

const PRIMERO = crearResumen();
const SEGUNDO = crearResumen({
  numero: 9,
  estado: 'en_reparto',
  fecha: '2026-10-28T15:00:00.000Z',
  total: 9900,
  unidades: 1,
  lineas: 1,
  cliente: { id: 7, nombre: 'Miscelánea Don Pepe' },
});

function normalizar(texto: string | null): string {
  return (texto ?? '').replace(/\s/g, ' ');
}

function tarjeta(numero: number) {
  return screen.getByRole('link', { name: new RegExp(`^Pedido #${numero},`) });
}

function paginado(paginaDos: () => Promise<PaginaPedidosEmpleado>) {
  listarSimulado.mockImplementation(function (filtro) {
    return filtro.pagina === 2
      ? paginaDos()
      : Promise.resolve(crearPagina([PRIMERO], { total: 2, porPagina: 1, totalPaginas: 2 }));
  });
}

describe('PaginaPedidos: listado', function () {
  beforeEach(function () {
    listarSimulado.mockReset();
    listarSimulado.mockResolvedValue(crearPagina([PRIMERO, SEGUNDO]));
  });

  it('muestra el estado de carga mientras consulta', async function () {
    listarSimulado.mockReturnValue(new Promise(function () {}));
    renderizarComo(ENCARGADA, '/pedidos');

    expect(await screen.findByRole('status')).toHaveTextContent('Cargando pedidos…');
    expect(screen.getByRole('link', { name: 'Nuevo pedido' })).toBeInTheDocument();
    expect(screen.getByLabelText('Ir al pedido #')).toBeInTheDocument();
  });

  it('muestra número, estado, fecha, cliente, total, unidades y líneas, y enlaza a la ficha', async function () {
    renderizarComo(ENCARGADA, '/pedidos');

    await screen.findByRole('list', { name: 'Pedidos' });

    expect(listarSimulado).toHaveBeenCalledWith({ pagina: 1 });
    expect(screen.getByText('2 pedidos')).toBeInTheDocument();
    const primero = tarjeta(15);
    expect(primero).toHaveAttribute('href', '/pedidos/15');
    expect(primero).toHaveAccessibleName(
      `Pedido #15, Facturado, Tienda La Esquina, ${formatearPesos(41800)}`,
    );
    const texto = normalizar(primero.textContent);
    expect(texto).toContain('Pedido #15');
    expect(texto).toContain('Facturado');
    expect(texto).toContain('Tienda La Esquina');
    expect(texto).toContain(normalizar(formatearFecha('2026-11-01T15:00:00.000Z')));
    expect(texto).toContain(normalizar(formatearPesos(41800)));
    expect(texto).toContain('3 unidades · 2 líneas');
    const segundo = tarjeta(9);
    expect(segundo).toHaveAttribute('href', '/pedidos/9');
    expect(normalizar(segundo.textContent)).toContain('1 unidad · 1 línea');
    expect(normalizar(segundo.textContent)).toContain('Miscelánea Don Pepe');
    expect(
      within(screen.getByRole('list', { name: 'Pedidos' }))
        .getAllByRole('link')
        .map(function (enlace) {
          return enlace.getAttribute('href');
        }),
    ).toEqual(['/pedidos/15', '/pedidos/9']);
    expect(screen.queryByRole('button', { name: 'Cargar más' })).not.toBeInTheDocument();
  });

  it('al pulsar un pedido abre su ficha', async function () {
    const usuario = userEvent.setup();
    const enrutador = renderizarComo(ENCARGADA, '/pedidos');

    await usuario.click(await screen.findByRole('link', { name: /^Pedido #9,/ }));

    expect(enrutador.state.location.pathname).toBe('/pedidos/9');
  });

  it('el distribuidor con pedidos.ver_propios también consulta el listado', async function () {
    renderizarComo(DISTRIBUIDOR, '/pedidos');

    expect(await screen.findByRole('link', { name: /^Pedido #15,/ })).toBeInTheDocument();
    expect(listarSimulado).toHaveBeenCalledWith({ pagina: 1 });
  });

  it('sin pedidos muestra el estado vacío y conserva Nuevo pedido', async function () {
    listarSimulado.mockResolvedValue(crearPagina([]));
    renderizarComo(ENCARGADA, '/pedidos');

    expect(await screen.findByText('Aún no hay pedidos')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Pedidos' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Nuevo pedido' })).toHaveAttribute(
      'href',
      '/pedidos/nuevo',
    );
  });

  it('si falla la primera carga muestra el error y Reintentar vuelve a consultar', async function () {
    const usuario = userEvent.setup();
    listarSimulado.mockRejectedValueOnce(new ErrorApi(500, ['Error del servidor']));
    renderizarComo(ENCARGADA, '/pedidos');

    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent('Error del servidor');

    await usuario.click(within(alerta).getByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByRole('link', { name: /^Pedido #15,/ })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(listarSimulado).toHaveBeenCalledTimes(2);
  });

  it('"Cargar más" agrega la siguiente página a la lista', async function () {
    const usuario = userEvent.setup();
    paginado(function () {
      return Promise.resolve(
        crearPagina([SEGUNDO], { pagina: 2, total: 2, porPagina: 1, totalPaginas: 2 }),
      );
    });
    renderizarComo(ENCARGADA, '/pedidos');
    await screen.findByRole('link', { name: /^Pedido #15,/ });

    await usuario.click(screen.getByRole('button', { name: 'Cargar más' }));

    expect(await screen.findByRole('link', { name: /^Pedido #9,/ })).toBeInTheDocument();
    expect(listarSimulado).toHaveBeenLastCalledWith({ pagina: 2 });
    expect(tarjeta(15)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cargar más' })).not.toBeInTheDocument();
  });

  it('si falla la siguiente página conserva las anteriores y permite reintentarla', async function () {
    const usuario = userEvent.setup();
    let fallar = true;
    paginado(function () {
      if (fallar) {
        return Promise.reject(new ErrorApi(503, ['Servicio no disponible']));
      }
      return Promise.resolve(
        crearPagina([SEGUNDO], { pagina: 2, total: 2, porPagina: 1, totalPaginas: 2 }),
      );
    });
    renderizarComo(ENCARGADA, '/pedidos');
    await screen.findByRole('link', { name: /^Pedido #15,/ });

    await usuario.click(screen.getByRole('button', { name: 'Cargar más' }));

    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent('Servicio no disponible');
    expect(tarjeta(15)).toBeInTheDocument();
    expect(screen.getByText('2 pedidos')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cargar más' })).not.toBeInTheDocument();

    fallar = false;
    await usuario.click(within(alerta).getByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByRole('link', { name: /^Pedido #9,/ })).toBeInTheDocument();
    expect(tarjeta(15)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(listarSimulado).toHaveBeenLastCalledWith({ pagina: 2 });
  });
});

describe('PaginaPedidos: sin permiso de consulta', function () {
  beforeEach(function () {
    listarSimulado.mockReset();
    listarSimulado.mockResolvedValue(crearPagina([PRIMERO]));
  });

  it('no consulta el listado y conserva Nuevo pedido e Ir al pedido #', async function () {
    renderizarComo(SIN_CONSULTA, '/pedidos');

    expect(await screen.findByRole('heading', { name: 'Pedidos' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Nuevo pedido' })).toHaveAttribute(
      'href',
      '/pedidos/nuevo',
    );
    expect(screen.getByLabelText('Ir al pedido #')).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Pedidos' })).not.toBeInTheDocument();
    expect(screen.queryByText('Aún no hay pedidos')).not.toBeInTheDocument();
    expect(listarSimulado).not.toHaveBeenCalled();
  });
});
