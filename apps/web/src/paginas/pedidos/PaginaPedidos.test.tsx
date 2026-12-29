import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { PaginaPedidosEmpleado, ResumenPedidoEmpleado } from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import { obtenerResumenAlertas } from '../../api/inventario';
import {
  buscarClientesPedidos,
  listarPedidosEmpleado,
  obtenerClientePedido,
  obtenerPedido,
} from '../../api/ventas';
import { renderizarComo } from '../../pruebas/catalogo';
import { formatearFecha } from '../../utilidades/fechas';
import { formatearPesos } from '../../utilidades/formato';
import type { UsuarioDePrueba } from '../../pruebas/sesion';
import { buscarEstado, consultarEstado, textoVisible } from '../../pruebas/consultas';

vi.mock('../../api/ventas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/ventas')>();
  return {
    ...original,
    listarPedidosEmpleado: vi.fn(),
    buscarClientesPedidos: vi.fn(),
    obtenerClientePedido: vi.fn(),
    obtenerPedido: vi.fn(),
  };
});

vi.mock('../../api/inventario', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/inventario')>();
  return { ...original, obtenerResumenAlertas: vi.fn() };
});

const listarSimulado = vi.mocked(listarPedidosEmpleado);
const buscarClientesSimulado = vi.mocked(buscarClientesPedidos);
const obtenerClienteSimulado = vi.mocked(obtenerClientePedido);
const MENSAJE_RANGO = 'La fecha desde no puede ser posterior a la fecha hasta';
vi.mocked(obtenerResumenAlertas).mockResolvedValue({ total: 0, agotadas: 0 });

const ENCARGADA: UsuarioDePrueba = {
  id: 2,
  nombre: 'Encargada de prueba',
  rolPredeterminado: 'encargada',
};
const DISTRIBUIDOR: UsuarioDePrueba = {
  id: 4,
  nombre: 'Distribuidor de prueba',
  rolPredeterminado: 'distribuidor',
};
const SIN_CONSULTA: UsuarioDePrueba = {
  ...DISTRIBUIDOR,
  permisos: ['pedidos.crear_por_cliente', 'pedidos.gestionar_propios'],
};

function crearResumen(cambios: Partial<ResumenPedidoEmpleado> = {}): ResumenPedidoEmpleado {
  return {
    mayorista: false,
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

    expect(await buscarEstado()).toHaveTextContent('Cargando pedidos…');
    expect(screen.getByRole('link', { name: 'Nuevo pedido' })).toBeInTheDocument();
    expect(screen.getByLabelText('Buscar cliente o pedido')).toBeInTheDocument();
  });

  it('muestra número, estado, fecha, cliente, total, unidades y líneas, y enlaza a la ficha', async function () {
    renderizarComo(ENCARGADA, '/pedidos');

    await screen.findByRole('list', { name: 'Pedidos' });

    expect(listarSimulado).toHaveBeenCalledWith({ pagina: 1, porPagina: 20 });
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
    expect(screen.queryByRole('button', { name: 'Página siguiente' })).not.toBeInTheDocument();
  });

  it('no tiene un control propio para activar notificaciones', async function () {
    renderizarComo(ENCARGADA, '/pedidos');

    await screen.findByRole('list', { name: 'Pedidos' });
    expect(screen.queryByRole('button', { name: /notificaciones/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /Avisos de pedidos/ })).not.toBeInTheDocument();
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
    expect(listarSimulado).toHaveBeenCalledWith({ pagina: 1, porPagina: 20 });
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

  it('"Página siguiente" muestra la siguiente página en lugar de la anterior', async function () {
    const usuario = userEvent.setup();
    paginado(function () {
      return Promise.resolve(
        crearPagina([SEGUNDO], { pagina: 2, total: 2, porPagina: 1, totalPaginas: 2 }),
      );
    });
    renderizarComo(ENCARGADA, '/pedidos');
    await screen.findByRole('link', { name: /^Pedido #15,/ });
    expect(screen.getByRole('button', { name: 'Página anterior' })).toBeDisabled();

    await usuario.click(screen.getByRole('button', { name: 'Página siguiente' }));

    expect(await screen.findByRole('link', { name: /^Pedido #9,/ })).toBeInTheDocument();
    expect(listarSimulado).toHaveBeenLastCalledWith({ pagina: 2, porPagina: 20 });
    expect(screen.queryByRole('link', { name: /^Pedido #15,/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Página siguiente' })).toBeDisabled();
    expect(screen.getByText('Página 2 de 2')).toBeInTheDocument();
  });

  it('si falla la siguiente página muestra el error y permite reintentarla', async function () {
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

    await usuario.click(screen.getByRole('button', { name: 'Página siguiente' }));

    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent('Servicio no disponible');

    fallar = false;
    await usuario.click(within(alerta).getByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByRole('link', { name: /^Pedido #9,/ })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(listarSimulado).toHaveBeenLastCalledWith({ pagina: 2, porPagina: 20 });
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
    expect(consultarEstado()).not.toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Pedidos' })).not.toBeInTheDocument();
    expect(screen.queryByText('Aún no hay pedidos')).not.toBeInTheDocument();
    expect(listarSimulado).not.toHaveBeenCalled();
  });
});

describe('PaginaPedidos: filtro por estado', function () {
  const ETIQUETAS = [
    'Todos',
    'Pendiente',
    'Facturado',
    'Empacado',
    'En reparto',
    'Entregado',
    'Cancelado',
  ];

  beforeEach(function () {
    listarSimulado.mockReset();
    listarSimulado.mockResolvedValue(crearPagina([PRIMERO, SEGUNDO]));
  });

  function grupo() {
    return screen.getByRole('group', { name: 'Filtrar por estado' });
  }

  function opcion(nombre: string) {
    return within(grupo()).getByRole('button', { name: nombre });
  }

  function seleccionadas() {
    return within(grupo())
      .getAllByRole('button')
      .filter(function (boton) {
        return boton.getAttribute('aria-pressed') === 'true';
      })
      .map(function (boton) {
        return textoVisible(boton);
      });
  }

  it('ofrece Todos y los seis estados con las etiquetas internas, con Todos activo por defecto', async function () {
    renderizarComo(ENCARGADA, '/pedidos');
    await screen.findByRole('list', { name: 'Pedidos' });

    expect(
      within(grupo())
        .getAllByRole('button')
        .map(function (boton) {
          return textoVisible(boton);
        }),
    ).toEqual(ETIQUETAS);
    expect(seleccionadas()).toEqual(['Todos']);
    expect(listarSimulado).toHaveBeenCalledWith({ estado: undefined, pagina: 1, porPagina: 20 });
  });

  it('lee el estado de ?estado= y consulta con él', async function () {
    renderizarComo(ENCARGADA, '/pedidos?estado=en_reparto');
    await screen.findByRole('list', { name: 'Pedidos' });

    expect(seleccionadas()).toEqual(['En reparto']);
    expect(listarSimulado).toHaveBeenCalledTimes(1);
    expect(listarSimulado).toHaveBeenCalledWith({ estado: 'en_reparto', pagina: 1, porPagina: 20 });
  });

  it.each(['abierto', 'PENDIENTE', ''])(
    'un estado desconocido (%p) se trata como Todos',
    async function (valor) {
      renderizarComo(ENCARGADA, `/pedidos?estado=${valor}`);
      await screen.findByRole('list', { name: 'Pedidos' });

      expect(seleccionadas()).toEqual(['Todos']);
      expect(listarSimulado).toHaveBeenCalledTimes(1);
      expect(listarSimulado).toHaveBeenCalledWith({ estado: undefined, pagina: 1, porPagina: 20 });
    },
  );

  it('seleccionar un estado actualiza la URL y consulta la página 1 de ese estado', async function () {
    const usuario = userEvent.setup();
    const enrutador = renderizarComo(ENCARGADA, '/pedidos');
    await screen.findByRole('list', { name: 'Pedidos' });

    await usuario.click(opcion('Cancelado'));

    expect(enrutador.state.location.search).toBe('?estado=cancelado');
    expect(seleccionadas()).toEqual(['Cancelado']);
    await waitFor(function () {
      expect(listarSimulado).toHaveBeenLastCalledWith({
        estado: 'cancelado',
        pagina: 1,
        porPagina: 20,
      });
    });

    await usuario.click(opcion('Todos'));

    expect(enrutador.state.location.search).toBe('');
    expect(seleccionadas()).toEqual(['Todos']);
  });

  it('al cambiar el filtro la lista reinicia en la página 1, también al volver a uno ya paginado', async function () {
    const usuario = userEvent.setup();
    paginado(function () {
      return Promise.resolve(
        crearPagina([SEGUNDO], { pagina: 2, total: 2, porPagina: 1, totalPaginas: 2 }),
      );
    });
    renderizarComo(ENCARGADA, '/pedidos');
    await screen.findByRole('link', { name: /^Pedido #15,/ });
    await usuario.click(screen.getByRole('button', { name: 'Página siguiente' }));
    await screen.findByRole('link', { name: /^Pedido #9,/ });

    await usuario.click(opcion('Pendiente'));

    await waitFor(function () {
      expect(listarSimulado).toHaveBeenLastCalledWith({
        estado: 'pendiente',
        pagina: 1,
        porPagina: 20,
      });
    });
    await waitFor(function () {
      expect(screen.queryByRole('link', { name: /^Pedido #9,/ })).not.toBeInTheDocument();
    });
    expect(tarjeta(15)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Página siguiente' })).toBeInTheDocument();

    listarSimulado.mockClear();
    await usuario.click(opcion('Todos'));

    await waitFor(function () {
      expect(listarSimulado).toHaveBeenCalledWith({ estado: undefined, pagina: 1, porPagina: 20 });
    });
    expect(listarSimulado).not.toHaveBeenCalledWith({
      estado: undefined,
      pagina: 2,
      porPagina: 20,
    });
    await screen.findByRole('link', { name: /^Pedido #15,/ });
    expect(screen.queryByRole('link', { name: /^Pedido #9,/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Página siguiente' })).toBeInTheDocument();
  });

  it('"Página siguiente" conserva el estado filtrado', async function () {
    const usuario = userEvent.setup();
    paginado(function () {
      return Promise.resolve(
        crearPagina([SEGUNDO], { pagina: 2, total: 2, porPagina: 1, totalPaginas: 2 }),
      );
    });
    const enrutador = renderizarComo(ENCARGADA, '/pedidos?estado=facturado');
    await screen.findByRole('link', { name: /^Pedido #15,/ });

    await usuario.click(screen.getByRole('button', { name: 'Página siguiente' }));

    await screen.findByRole('link', { name: /^Pedido #9,/ });
    expect(
      listarSimulado.mock.calls.map(function (llamada) {
        return llamada[0];
      }),
    ).toEqual([
      { estado: 'facturado', pagina: 1, porPagina: 20 },
      { estado: 'facturado', pagina: 2, porPagina: 20 },
    ]);
    expect(enrutador.state.location.search).toBe('?estado=facturado');
    expect(seleccionadas()).toEqual(['Facturado']);
  });

  it('sin pedidos en el estado elegido lo indica y ofrece ver todos', async function () {
    const usuario = userEvent.setup();
    listarSimulado.mockImplementation(function (filtro) {
      return Promise.resolve(crearPagina(filtro.estado ? [] : [PRIMERO]));
    });
    const enrutador = renderizarComo(ENCARGADA, '/pedidos?estado=entregado');

    expect(await screen.findByText('No hay pedidos con estado Entregado')).toBeInTheDocument();
    expect(screen.queryByText('Aún no hay pedidos')).not.toBeInTheDocument();

    await usuario.click(screen.getByRole('button', { name: 'Ver todos los pedidos' }));

    expect(enrutador.state.location.search).toBe('');
    expect(await screen.findByRole('link', { name: /^Pedido #15,/ })).toBeInTheDocument();
    expect(seleccionadas()).toEqual(['Todos']);
  });

  it('sin permiso de consulta no muestra el filtro ni consulta, aunque la URL traiga un estado', async function () {
    renderizarComo(SIN_CONSULTA, '/pedidos?estado=pendiente');

    expect(await screen.findByRole('heading', { name: 'Pedidos' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Filtrar por estado' })).not.toBeInTheDocument();
    expect(listarSimulado).not.toHaveBeenCalled();
  });
});

describe('PaginaPedidos: filtro por fechas', function () {
  const PAGINA_UNO = crearPagina([PRIMERO], { total: 2, porPagina: 1, totalPaginas: 2 });
  const PAGINA_DOS = crearPagina([SEGUNDO], { pagina: 2, total: 2, porPagina: 1, totalPaginas: 2 });

  beforeEach(function () {
    listarSimulado.mockReset();
    listarSimulado.mockImplementation(function (filtro) {
      return Promise.resolve(filtro.pagina === 2 ? PAGINA_DOS : PAGINA_UNO);
    });
  });

  function campo(nombre: 'Desde' | 'Hasta') {
    return screen.getByLabelText(nombre);
  }

  function cambiarFecha(nombre: 'Desde' | 'Hasta', valor: string) {
    fireEvent.change(campo(nombre), { target: { value: valor } });
  }

  function parametrosUrl(enrutador: ReturnType<typeof renderizarComo>) {
    return Object.fromEntries(new URLSearchParams(enrutador.state.location.search));
  }

  function llamadas() {
    return listarSimulado.mock.calls.map(function (llamada) {
      return llamada[0];
    });
  }

  it('lee desde y hasta de la URL y consulta con ambos', async function () {
    renderizarComo(ENCARGADA, '/pedidos?desde=2026-10-01&hasta=2026-10-31');
    await screen.findByRole('list', { name: 'Pedidos' });

    expect(campo('Desde')).toHaveValue('2026-10-01');
    expect(campo('Hasta')).toHaveValue('2026-10-31');
    expect(llamadas()).toEqual([
      { estado: undefined, desde: '2026-10-01', hasta: '2026-10-31', pagina: 1, porPagina: 20 },
    ]);
  });

  it.each([
    ['2026-02-30', '2026-13-01'],
    ['ayer', '01/10/2026'],
    ['2026-1-5', '2026-10-01T00:00'],
  ])('ignora las fechas inválidas de la URL (%s, %s)', async function (desde, hasta) {
    renderizarComo(ENCARGADA, `/pedidos?desde=${desde}&hasta=${hasta}`);
    await screen.findByRole('list', { name: 'Pedidos' });

    expect(campo('Desde')).toHaveValue('');
    expect(campo('Hasta')).toHaveValue('');
    expect(screen.queryByText(MENSAJE_RANGO)).not.toBeInTheDocument();
    expect(llamadas()).toEqual([
      { estado: undefined, desde: undefined, hasta: undefined, pagina: 1, porPagina: 20 },
    ]);
  });

  it('cambiar las fechas actualiza la URL y consulta la página 1; vaciar una la quita', async function () {
    const enrutador = renderizarComo(ENCARGADA, '/pedidos');
    await screen.findByRole('list', { name: 'Pedidos' });

    cambiarFecha('Desde', '2026-10-01');
    cambiarFecha('Hasta', '2026-10-15');

    expect(parametrosUrl(enrutador)).toEqual({ desde: '2026-10-01', hasta: '2026-10-15' });
    await waitFor(function () {
      expect(listarSimulado).toHaveBeenLastCalledWith({
        estado: undefined,
        desde: '2026-10-01',
        hasta: '2026-10-15',
        pagina: 1,
        porPagina: 20,
      });
    });

    cambiarFecha('Desde', '');

    expect(parametrosUrl(enrutador)).toEqual({ hasta: '2026-10-15' });
    await waitFor(function () {
      expect(listarSimulado).toHaveBeenLastCalledWith({
        estado: undefined,
        desde: undefined,
        hasta: '2026-10-15',
        pagina: 1,
        porPagina: 20,
      });
    });
  });

  it('con desde posterior a hasta en la URL muestra el error y no consulta', async function () {
    renderizarComo(ENCARGADA, '/pedidos?estado=pendiente&desde=2026-10-31&hasta=2026-10-01');

    expect(await screen.findByRole('alert')).toHaveTextContent(MENSAJE_RANGO);
    expect(campo('Desde')).toHaveAttribute('aria-invalid', 'true');
    expect(campo('Hasta')).toHaveAttribute('aria-invalid', 'true');
    expect(campo('Desde')).toHaveAccessibleDescription(MENSAJE_RANGO);
    expect(screen.queryByRole('list', { name: 'Pedidos' })).not.toBeInTheDocument();
    expect(consultarEstado()).not.toBeInTheDocument();
    expect(listarSimulado).not.toHaveBeenCalled();
  });

  it('el mismo día en desde y hasta es un rango válido', async function () {
    renderizarComo(ENCARGADA, '/pedidos?desde=2026-10-05&hasta=2026-10-05');
    await screen.findByRole('list', { name: 'Pedidos' });

    expect(screen.queryByText(MENSAJE_RANGO)).not.toBeInTheDocument();
    expect(llamadas()).toEqual([
      { estado: undefined, desde: '2026-10-05', hasta: '2026-10-05', pagina: 1, porPagina: 20 },
    ]);
  });

  it('al invertir el rango deja de consultar y al corregirlo vuelve a la página 1', async function () {
    renderizarComo(ENCARGADA, '/pedidos?hasta=2026-10-10');
    await screen.findByRole('list', { name: 'Pedidos' });
    listarSimulado.mockClear();

    cambiarFecha('Desde', '2026-10-20');

    expect(await screen.findByText(MENSAJE_RANGO)).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Pedidos' })).not.toBeInTheDocument();
    expect(listarSimulado).not.toHaveBeenCalled();

    cambiarFecha('Hasta', '2026-10-31');

    await screen.findByRole('list', { name: 'Pedidos' });
    expect(screen.queryByText(MENSAJE_RANGO)).not.toBeInTheDocument();
    expect(llamadas()).toEqual([
      { estado: undefined, desde: '2026-10-20', hasta: '2026-10-31', pagina: 1, porPagina: 20 },
    ]);
  });

  it('cambiar fechas conserva el estado y cambiar el estado conserva las fechas', async function () {
    const usuario = userEvent.setup();
    const enrutador = renderizarComo(ENCARGADA, '/pedidos?estado=pendiente');
    await screen.findByRole('list', { name: 'Pedidos' });

    cambiarFecha('Desde', '2026-10-01');

    expect(parametrosUrl(enrutador)).toEqual({ estado: 'pendiente', desde: '2026-10-01' });
    await waitFor(function () {
      expect(listarSimulado).toHaveBeenLastCalledWith({
        estado: 'pendiente',
        desde: '2026-10-01',
        hasta: undefined,
        pagina: 1,
        porPagina: 20,
      });
    });

    await usuario.click(
      within(screen.getByRole('group', { name: 'Filtrar por estado' })).getByRole('button', {
        name: 'Cancelado',
      }),
    );

    expect(parametrosUrl(enrutador)).toEqual({ estado: 'cancelado', desde: '2026-10-01' });
    expect(campo('Desde')).toHaveValue('2026-10-01');
    await waitFor(function () {
      expect(listarSimulado).toHaveBeenLastCalledWith({
        estado: 'cancelado',
        desde: '2026-10-01',
        hasta: undefined,
        pagina: 1,
        porPagina: 20,
      });
    });
  });

  it('"Página siguiente" conserva el estado y las fechas', async function () {
    const usuario = userEvent.setup();
    renderizarComo(ENCARGADA, '/pedidos?estado=facturado&desde=2026-10-01&hasta=2026-10-31');
    await screen.findByRole('link', { name: /^Pedido #15,/ });

    await usuario.click(screen.getByRole('button', { name: 'Página siguiente' }));

    await screen.findByRole('link', { name: /^Pedido #9,/ });
    expect(llamadas()).toEqual([
      { estado: 'facturado', desde: '2026-10-01', hasta: '2026-10-31', pagina: 1, porPagina: 20 },
      { estado: 'facturado', desde: '2026-10-01', hasta: '2026-10-31', pagina: 2, porPagina: 20 },
    ]);
  });

  it('al volver a una combinación de fechas ya paginada reinicia en la página 1', async function () {
    const usuario = userEvent.setup();
    renderizarComo(ENCARGADA, '/pedidos?desde=2026-10-01');
    await screen.findByRole('link', { name: /^Pedido #15,/ });
    await usuario.click(screen.getByRole('button', { name: 'Página siguiente' }));
    await screen.findByRole('link', { name: /^Pedido #9,/ });

    cambiarFecha('Desde', '2026-10-02');
    await waitFor(function () {
      expect(listarSimulado).toHaveBeenLastCalledWith(
        expect.objectContaining({ desde: '2026-10-02', pagina: 1, porPagina: 20 }),
      );
    });
    await waitFor(function () {
      expect(screen.queryByRole('link', { name: /^Pedido #9,/ })).not.toBeInTheDocument();
    });
    listarSimulado.mockClear();

    cambiarFecha('Desde', '2026-10-01');

    await waitFor(function () {
      expect(listarSimulado).toHaveBeenCalledWith(
        expect.objectContaining({ desde: '2026-10-01', pagina: 1, porPagina: 20 }),
      );
    });
    await screen.findByRole('link', { name: /^Pedido #15,/ });
    expect(llamadas()).toEqual([
      { estado: undefined, desde: '2026-10-01', hasta: undefined, pagina: 1, porPagina: 20 },
    ]);
    expect(screen.queryByRole('link', { name: /^Pedido #9,/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Página siguiente' })).toBeInTheDocument();
  });

  it.each([
    ['/pedidos?desde=2026-10-01', 'No hay pedidos en estas fechas'],
    [
      '/pedidos?estado=entregado&hasta=2026-10-31',
      'No hay pedidos con estado Entregado en estas fechas',
    ],
  ])(
    'sin resultados en %s lo indica y "Ver todos" quita todos los filtros',
    async function (ruta, mensaje) {
      const usuario = userEvent.setup();
      listarSimulado.mockImplementation(function (filtro) {
        return Promise.resolve(
          crearPagina(filtro.estado || filtro.desde || filtro.hasta ? [] : [PRIMERO]),
        );
      });
      const enrutador = renderizarComo(ENCARGADA, ruta);

      expect(await screen.findByText(mensaje)).toBeInTheDocument();

      await usuario.click(screen.getByRole('button', { name: 'Ver todos los pedidos' }));

      expect(enrutador.state.location.search).toBe('');
      expect(await screen.findByRole('link', { name: /^Pedido #15,/ })).toBeInTheDocument();
      expect(campo('Desde')).toHaveValue('');
      expect(campo('Hasta')).toHaveValue('');
    },
  );

  it('sin permiso de consulta no muestra los campos de fecha', async function () {
    renderizarComo(SIN_CONSULTA, '/pedidos?desde=2026-10-01');

    expect(await screen.findByRole('heading', { name: 'Pedidos' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Desde')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Hasta')).not.toBeInTheDocument();
    expect(listarSimulado).not.toHaveBeenCalled();
  });
});

describe('PaginaPedidos: filtro por cliente', function () {
  const ESQUINA = { id: 4, nombre: 'Tienda La Esquina' };
  const PAGINA_UNO = crearPagina([PRIMERO], { total: 2, porPagina: 1, totalPaginas: 2 });
  const PAGINA_DOS = crearPagina([SEGUNDO], { pagina: 2, total: 2, porPagina: 1, totalPaginas: 2 });

  beforeEach(function () {
    listarSimulado.mockReset();
    buscarClientesSimulado.mockReset();
    obtenerClienteSimulado.mockReset();
    listarSimulado.mockImplementation(function (filtro) {
      return Promise.resolve(filtro.pagina === 2 ? PAGINA_DOS : PAGINA_UNO);
    });
    buscarClientesSimulado.mockResolvedValue([ESQUINA]);
    obtenerClienteSimulado.mockResolvedValue(ESQUINA);
  });

  function parametrosUrl(enrutador: ReturnType<typeof renderizarComo>) {
    return Object.fromEntries(new URLSearchParams(enrutador.state.location.search));
  }

  function llamadas() {
    return listarSimulado.mock.calls.map(function (llamada) {
      return llamada[0];
    });
  }

  async function clienteMostrado() {
    await waitFor(function () {
      expect(screen.getByLabelText('Buscar cliente o pedido')).toHaveValue('Tienda La Esquina');
    });
  }

  async function elegirCliente(usuario: ReturnType<typeof userEvent.setup>) {
    await usuario.type(screen.getByLabelText('Buscar cliente o pedido'), 'esq');
    await usuario.click(await screen.findByRole('button', { name: 'Tienda La Esquina' }));
  }

  it('lee clienteId de la URL, resuelve su nombre y consulta con él', async function () {
    renderizarComo(ENCARGADA, '/pedidos?clienteId=4');

    await clienteMostrado();
    await screen.findByRole('list', { name: 'Pedidos' });
    expect(obtenerClienteSimulado).toHaveBeenCalledWith(4);
    expect(llamadas()).toEqual([{ clienteId: 4, pagina: 1, porPagina: 20 }]);
  });

  it.each(['abc', '0', '-4', '1.5', '2147483648'])(
    'ignora el clienteId inválido %s',
    async function (valor) {
      renderizarComo(ENCARGADA, `/pedidos?clienteId=${valor}`);
      await screen.findByRole('list', { name: 'Pedidos' });

      expect(screen.getByLabelText('Buscar cliente o pedido')).toBeInTheDocument();
      expect(obtenerClienteSimulado).not.toHaveBeenCalled();
      expect(llamadas()).toEqual([{ clienteId: undefined, pagina: 1, porPagina: 20 }]);
    },
  );

  it('elegir un cliente conserva estado y fechas en la URL y en la consulta', async function () {
    const usuario = userEvent.setup();
    const enrutador = renderizarComo(
      ENCARGADA,
      '/pedidos?estado=pendiente&desde=2026-10-01&hasta=2026-10-31',
    );
    await screen.findByRole('list', { name: 'Pedidos' });

    await elegirCliente(usuario);

    expect(parametrosUrl(enrutador)).toEqual({
      estado: 'pendiente',
      desde: '2026-10-01',
      hasta: '2026-10-31',
      clienteId: '4',
    });
    await waitFor(function () {
      expect(listarSimulado).toHaveBeenLastCalledWith({
        estado: 'pendiente',
        clienteId: 4,
        desde: '2026-10-01',
        hasta: '2026-10-31',
        pagina: 1,
        porPagina: 20,
      });
    });
  });

  it('al editar el texto el listado y la URL siguen filtrando por el cliente indicado', async function () {
    const usuario = userEvent.setup();
    const enrutador = renderizarComo(ENCARGADA, '/pedidos?estado=pendiente&clienteId=4');
    await clienteMostrado();
    await screen.findByRole('list', { name: 'Pedidos' });
    listarSimulado.mockClear();

    await usuario.type(screen.getByLabelText('Buscar cliente o pedido'), ' sur');

    expect(screen.getByText(/Sigue filtrando por/)).toHaveTextContent(
      'Sigue filtrando por Tienda La Esquina',
    );
    expect(parametrosUrl(enrutador)).toEqual({ estado: 'pendiente', clienteId: '4' });
    expect(screen.getByRole('list', { name: 'Pedidos' })).toBeInTheDocument();
    expect(listarSimulado).not.toHaveBeenCalled();
  });

  it('borrar el campo quita el cliente y conserva estado y fechas', async function () {
    const usuario = userEvent.setup();
    const enrutador = renderizarComo(
      ENCARGADA,
      '/pedidos?estado=pendiente&clienteId=4&hasta=2026-10-31',
    );
    await clienteMostrado();

    await usuario.clear(screen.getByLabelText('Buscar cliente o pedido'));

    expect(parametrosUrl(enrutador)).toEqual({ estado: 'pendiente', hasta: '2026-10-31' });
    await waitFor(function () {
      expect(listarSimulado).toHaveBeenLastCalledWith({
        estado: 'pendiente',
        clienteId: undefined,
        desde: undefined,
        hasta: '2026-10-31',
        pagina: 1,
        porPagina: 20,
      });
    });
  });

  it('quitar el cliente conserva estado y fechas', async function () {
    const usuario = userEvent.setup();
    const enrutador = renderizarComo(
      ENCARGADA,
      '/pedidos?estado=empacado&desde=2026-10-01&clienteId=4',
    );
    await clienteMostrado();

    await usuario.click(screen.getByRole('button', { name: 'Quitar cliente' }));

    expect(parametrosUrl(enrutador)).toEqual({ estado: 'empacado', desde: '2026-10-01' });
    await waitFor(function () {
      expect(listarSimulado).toHaveBeenLastCalledWith({
        estado: 'empacado',
        clienteId: undefined,
        desde: '2026-10-01',
        hasta: undefined,
        pagina: 1,
        porPagina: 20,
      });
    });
  });

  it('cambiar estado o fechas conserva el cliente', async function () {
    const usuario = userEvent.setup();
    const enrutador = renderizarComo(ENCARGADA, '/pedidos?clienteId=4');
    await clienteMostrado();

    await usuario.click(
      within(screen.getByRole('group', { name: 'Filtrar por estado' })).getByRole('button', {
        name: 'Entregado',
      }),
    );
    fireEvent.change(screen.getByLabelText('Hasta'), { target: { value: '2026-10-31' } });

    expect(parametrosUrl(enrutador)).toEqual({
      clienteId: '4',
      estado: 'entregado',
      hasta: '2026-10-31',
    });
    expect(screen.getByLabelText('Buscar cliente o pedido')).toHaveValue('Tienda La Esquina');
    await waitFor(function () {
      expect(listarSimulado).toHaveBeenLastCalledWith(
        expect.objectContaining({
          estado: 'entregado',
          clienteId: 4,
          hasta: '2026-10-31',
          pagina: 1,
          porPagina: 20,
        }),
      );
    });
  });

  it('"Página siguiente" conserva cliente, estado y fechas', async function () {
    const usuario = userEvent.setup();
    renderizarComo(ENCARGADA, '/pedidos?estado=facturado&clienteId=4&desde=2026-10-01');
    await screen.findByRole('link', { name: /^Pedido #15,/ });

    await usuario.click(screen.getByRole('button', { name: 'Página siguiente' }));

    await screen.findByRole('link', { name: /^Pedido #9,/ });
    expect(llamadas()).toEqual([
      { estado: 'facturado', clienteId: 4, desde: '2026-10-01', pagina: 1, porPagina: 20 },
      { estado: 'facturado', clienteId: 4, desde: '2026-10-01', pagina: 2, porPagina: 20 },
    ]);
  });

  it('al volver a un cliente ya paginado reinicia en la página 1', async function () {
    const usuario = userEvent.setup();
    renderizarComo(ENCARGADA, '/pedidos?clienteId=4');
    await screen.findByRole('link', { name: /^Pedido #15,/ });
    await usuario.click(screen.getByRole('button', { name: 'Página siguiente' }));
    await screen.findByRole('link', { name: /^Pedido #9,/ });
    await usuario.click(screen.getByRole('button', { name: 'Quitar cliente' }));
    await waitFor(function () {
      expect(screen.queryByRole('link', { name: /^Pedido #9,/ })).not.toBeInTheDocument();
    });
    listarSimulado.mockClear();

    await elegirCliente(usuario);

    await waitFor(function () {
      expect(listarSimulado).toHaveBeenCalledWith(
        expect.objectContaining({ clienteId: 4, pagina: 1, porPagina: 20 }),
      );
    });
    await screen.findByRole('link', { name: /^Pedido #15,/ });
    expect(llamadas()).toEqual([{ clienteId: 4, pagina: 1, porPagina: 20 }]);
    expect(screen.queryByRole('link', { name: /^Pedido #9,/ })).not.toBeInTheDocument();
  });

  it('si el cliente de la URL no existe lo quita y conserva el resto de filtros', async function () {
    obtenerClienteSimulado.mockRejectedValue(new ErrorApi(404, ['El cliente no existe']));
    const enrutador = renderizarComo(ENCARGADA, '/pedidos?estado=pendiente&clienteId=99');

    await waitFor(function () {
      expect(parametrosUrl(enrutador)).toEqual({ estado: 'pendiente' });
    });
    expect(await screen.findByLabelText('Buscar cliente o pedido')).toBeInTheDocument();
  });

  it.each([
    ['/pedidos?clienteId=4', 'No hay pedidos de este cliente'],
    [
      '/pedidos?estado=pendiente&clienteId=4&desde=2026-10-01',
      'No hay pedidos con estado Pendiente de este cliente en estas fechas',
    ],
  ])(
    'sin resultados en %s lo indica y "Ver todos" quita también el cliente',
    async function (ruta, mensaje) {
      const usuario = userEvent.setup();
      listarSimulado.mockImplementation(function (filtro) {
        return Promise.resolve(
          crearPagina(
            filtro.estado || filtro.clienteId !== undefined || filtro.desde || filtro.hasta
              ? []
              : [PRIMERO],
          ),
        );
      });
      const enrutador = renderizarComo(ENCARGADA, ruta);

      expect(await screen.findByText(mensaje)).toBeInTheDocument();

      await usuario.click(screen.getByRole('button', { name: 'Ver todos los pedidos' }));

      expect(enrutador.state.location.search).toBe('');
      expect(await screen.findByRole('link', { name: /^Pedido #15,/ })).toBeInTheDocument();
      expect(screen.getByLabelText('Buscar cliente o pedido')).toHaveValue('');
    },
  );
});

describe('PaginaPedidos: ir al detalle y volver con los filtros', function () {
  const BUSQUEDA = '?estado=pendiente&clienteId=4&desde=2026-10-01&hasta=2026-10-31';

  beforeEach(function () {
    listarSimulado.mockReset();
    obtenerClienteSimulado.mockReset();
    vi.mocked(obtenerPedido).mockReset();
    listarSimulado.mockResolvedValue(crearPagina([PRIMERO, SEGUNDO]));
    obtenerClienteSimulado.mockResolvedValue({ id: 4, nombre: 'Tienda La Esquina' });
    vi.mocked(obtenerPedido).mockReturnValue(new Promise(function () {}));
  });

  async function comprobarFiltrosRestaurados() {
    expect(
      await within(screen.getByRole('group', { name: 'Filtrar por estado' })).findByRole('button', {
        name: 'Pendiente',
        pressed: true,
      }),
    ).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Quitar cliente' })).toBeInTheDocument();
    expect(obtenerClienteSimulado).toHaveBeenCalledWith(4);
    expect(screen.getByLabelText('Buscar cliente o pedido')).toHaveValue('Tienda La Esquina');
    expect(screen.getByLabelText('Desde')).toHaveValue('2026-10-01');
    expect(screen.getByLabelText('Hasta')).toHaveValue('2026-10-31');
    await waitFor(function () {
      expect(listarSimulado).toHaveBeenLastCalledWith({
        estado: 'pendiente',
        clienteId: 4,
        desde: '2026-10-01',
        hasta: '2026-10-31',
        pagina: 1,
        porPagina: 20,
      });
    });
  }

  it('cada tarjeta abre el detalle llevando los filtros y "Volver a pedidos" los conserva', async function () {
    const usuario = userEvent.setup();
    const enrutador = renderizarComo(ENCARGADA, `/pedidos${BUSQUEDA}`);
    await screen.findByRole('list', { name: 'Pedidos' });

    expect(tarjeta(15)).toHaveAttribute('href', `/pedidos/15${BUSQUEDA}`);
    expect(tarjeta(9)).toHaveAttribute('href', `/pedidos/9${BUSQUEDA}`);

    await usuario.click(tarjeta(15));

    expect(enrutador.state.location.pathname).toBe('/pedidos/15');
    expect(enrutador.state.location.search).toBe(BUSQUEDA);
    expect(vi.mocked(obtenerPedido)).toHaveBeenCalledWith(15);
    const volver = await screen.findByRole('link', { name: 'Volver a pedidos' });
    expect(volver).toHaveAttribute('href', `/pedidos${BUSQUEDA}`);

    await usuario.click(volver);

    expect(enrutador.state.location.pathname).toBe('/pedidos');
    expect(enrutador.state.location.search).toBe(BUSQUEDA);
    await comprobarFiltrosRestaurados();
  });

  it('al abrir directamente un enlace del detalle con filtros, "Volver a pedidos" los restaura', async function () {
    const usuario = userEvent.setup();
    const enrutador = renderizarComo(ENCARGADA, `/pedidos/15${BUSQUEDA}`);

    const volver = await screen.findByRole('link', { name: 'Volver a pedidos' });
    expect(volver).toHaveAttribute('href', `/pedidos${BUSQUEDA}`);
    expect(listarSimulado).not.toHaveBeenCalled();

    await usuario.click(volver);

    expect(enrutador.state.location.search).toBe(BUSQUEDA);
    await comprobarFiltrosRestaurados();
  });

  it('sin filtros la tarjeta y "Volver a pedidos" usan las rutas simples', async function () {
    const usuario = userEvent.setup();
    const enrutador = renderizarComo(ENCARGADA, '/pedidos');
    await screen.findByRole('list', { name: 'Pedidos' });

    expect(tarjeta(15)).toHaveAttribute('href', '/pedidos/15');

    await usuario.click(tarjeta(15));

    expect(await screen.findByRole('link', { name: 'Volver a pedidos' })).toHaveAttribute(
      'href',
      '/pedidos',
    );
    expect(enrutador.state.location.search).toBe('');
  });
});
