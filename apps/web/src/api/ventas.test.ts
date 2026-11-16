import { ErrorApi, solicitar } from './cliente';
import {
  asignarEntrega,
  cancelarMiPedido,
  cancelarPedido,
  buscarClientesFacturas,
  buscarPedidosParaDevolucion,
  clavesVentas,
  clienteRepetido,
  editarMiPedido,
  editarPedido,
  eliminarFotoDevolucion,
  obtenerPedido,
  pedidoActualDeConflicto,
  crearCliente,
  crearPedidoCliente,
  crearPedidoPorCliente,
  listarClientes,
  listarDevoluciones,
  lineasPrecioCambiado,
  lineasSinStock,
  empacarPedido,
  entregarPedido,
  iniciarEntrega,
  obtenerDespachoEntregas,
  obtenerTableroEntregas,
  facturarPedido,
  listarFacturas,
  listarMisPedidos,
  listarPedidosEmpleado,
  listarPedidosPorEmpacar,
  obtenerClienteFactura,
  obtenerDevolucion,
  obtenerFactura,
  obtenerMiPedido,
  obtenerPedidoParaDevolucion,
  registrarDevolucion,
  resolverDevolucion,
  subirFotoDevolucion,
} from './ventas';

vi.mock('./cliente', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('./cliente')>();
  return { ...original, solicitar: vi.fn() };
});

const LINEA_STOCK = {
  varianteId: 8,
  nombre: 'Toalla de baño (Azul)',
  solicitado: 3,
  disponible: 2,
  motivo: 'stock',
};
const LINEA_PRECIO = {
  varianteId: 5,
  nombre: 'Canasta organizadora',
  precioEsperado: 15000,
  precioActual: 16500,
};

function conflicto(lineas: unknown, estado = 409): ErrorApi {
  return new ErrorApi(estado, ['Conflicto'], { statusCode: estado, message: 'Conflicto', lineas });
}

describe('lineasSinStock', function () {
  it('devuelve las líneas cuando la forma es válida', function () {
    const sinPrecio = { ...LINEA_STOCK, varianteId: 9, motivo: 'no_disponible', disponible: 0 };

    expect(lineasSinStock(conflicto([LINEA_STOCK, sinPrecio]))).toEqual([LINEA_STOCK, sinPrecio]);
  });

  it.each([
    ['un error que no es ErrorApi', new Error('red')],
    ['otro estado', conflicto([LINEA_STOCK], 400)],
    ['datos nulos', new ErrorApi(409, ['x'])],
    ['datos que no son objeto', new ErrorApi(409, ['x'], 'texto')],
    ['lineas que no son lista', conflicto({ varianteId: 8 })],
    ['lineas vacías', conflicto([])],
    ['un motivo desconocido', conflicto([{ ...LINEA_STOCK, motivo: 'otro' }])],
    ['un campo con otro tipo', conflicto([{ ...LINEA_STOCK, solicitado: '3' }])],
    ['líneas de precio', conflicto([LINEA_PRECIO])],
  ])('con %s devuelve una lista vacía', function (_caso, error) {
    expect(lineasSinStock(error)).toEqual([]);
  });
});

describe('lineasPrecioCambiado', function () {
  it('devuelve las líneas, también con precio actual nulo', function () {
    const sinVigente = { ...LINEA_PRECIO, varianteId: 6, precioActual: null };

    expect(lineasPrecioCambiado(conflicto([LINEA_PRECIO, sinVigente]))).toEqual([
      LINEA_PRECIO,
      sinVigente,
    ]);
  });

  it.each([
    ['líneas de stock', conflicto([LINEA_STOCK])],
    ['un precio esperado que no es número', conflicto([{ ...LINEA_PRECIO, precioEsperado: null }])],
    ['una línea nula', conflicto([LINEA_PRECIO, null])],
    ['un error que no es ErrorApi', 'error'],
  ])('con %s devuelve una lista vacía', function (_caso, error) {
    expect(lineasPrecioCambiado(error)).toEqual([]);
  });
});

describe('crearPedidoCliente', function () {
  it('envía la solicitud por POST a /ventas/pedidos', async function () {
    const solicitud = {
      lineas: [{ varianteId: 1, cantidad: 2, precioEsperado: 9900 }],
      claveIdempotencia: '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b',
    };
    vi.mocked(solicitar).mockResolvedValue({ id: 1 });

    await crearPedidoCliente(solicitud);

    expect(solicitar).toHaveBeenCalledWith('/ventas/pedidos', {
      metodo: 'POST',
      cuerpo: solicitud,
    });
  });
});

describe('mis pedidos', function () {
  beforeEach(function () {
    vi.mocked(solicitar).mockReset();
    vi.mocked(solicitar).mockResolvedValue({});
  });

  it('listarMisPedidos arma la consulta solo con los filtros presentes', async function () {
    await listarMisPedidos({});
    await listarMisPedidos({ estado: 'entregado', pagina: 2, porPagina: 10 });

    expect(vi.mocked(solicitar).mock.calls).toEqual([
      ['/ventas/mis-pedidos'],
      ['/ventas/mis-pedidos?estado=entregado&pagina=2&porPagina=10'],
    ]);
  });

  it('listarPedidosPorEmpacar arma la consulta solo con la paginación presente', async function () {
    await listarPedidosPorEmpacar({});
    await listarPedidosPorEmpacar({ pagina: 2, porPagina: 10 });

    expect(vi.mocked(solicitar).mock.calls).toEqual([
      ['/ventas/empaque/pedidos'],
      ['/ventas/empaque/pedidos?pagina=2&porPagina=10'],
    ]);
  });

  it('empacarPedido envía el POST del pedido', async function () {
    await empacarPedido(15);

    expect(solicitar).toHaveBeenCalledWith('/ventas/empaque/pedidos/15/empacar', {
      metodo: 'POST',
    });
  });

  it('listarPedidosEmpleado sin filtros consulta la ruta base', async function () {
    await listarPedidosEmpleado({});

    expect(solicitar).toHaveBeenCalledWith('/ventas/pedidos');
  });

  it('listarPedidosEmpleado envía todos los filtros presentes', async function () {
    await listarPedidosEmpleado({
      estado: 'en_reparto',
      clienteId: 4,
      desde: '2026-10-01',
      hasta: '2026-10-31',
      pagina: 2,
      porPagina: 50,
    });

    expect(solicitar).toHaveBeenCalledWith(
      '/ventas/pedidos?estado=en_reparto&clienteId=4&desde=2026-10-01&hasta=2026-10-31&pagina=2&porPagina=50',
    );
  });

  it.each([
    [{ estado: 'cancelado' as const }, 'estado=cancelado'],
    [{ clienteId: 7 }, 'clienteId=7'],
    [{ desde: '2026-10-01' }, 'desde=2026-10-01'],
    [{ hasta: '2026-10-31' }, 'hasta=2026-10-31'],
    [{ pagina: 3 }, 'pagina=3'],
    [{ porPagina: 20 }, 'porPagina=20'],
  ])('listarPedidosEmpleado con %j solo envía ese parámetro', async function (filtro, consulta) {
    await listarPedidosEmpleado(filtro);

    expect(solicitar).toHaveBeenCalledWith(`/ventas/pedidos?${consulta}`);
  });

  it('listarPedidosEmpleado omite los filtros vacíos o sin definir', async function () {
    await listarPedidosEmpleado({
      estado: undefined,
      clienteId: undefined,
      desde: '',
      hasta: '',
      pagina: undefined,
      porPagina: undefined,
    });

    expect(solicitar).toHaveBeenCalledWith('/ventas/pedidos');
  });

  it('la clave de pedidos del personal es propia y distinta de Mis pedidos y Por empacar', function () {
    const filtro = { estado: 'pendiente' as const, pagina: 2 };

    expect(clavesVentas.listaPedidosEmpleado(filtro)).toEqual([
      'ventas',
      'pedidos',
      'lista',
      filtro,
    ]);
    expect(clavesVentas.listaPedidosEmpleado(filtro).slice(0, 1)).toEqual(clavesVentas.todas);
    expect(clavesVentas.listaPedidosEmpleado(filtro).slice(0, 2)).not.toEqual(
      clavesVentas.misPedidos,
    );
    expect(clavesVentas.listaPedidosEmpleado(filtro).slice(0, 3)).not.toEqual(
      clavesVentas.listaMisPedidos(filtro).slice(0, 3),
    );
    expect(clavesVentas.listaPedidosEmpleado(filtro).slice(0, 3)).not.toEqual(
      clavesVentas.porEmpacar,
    );
    expect(clavesVentas.listaPedidosEmpleado(filtro).slice(0, 3)).not.toEqual(
      clavesVentas.pedido(2).slice(0, 3),
    );
    expect(clavesVentas.listaPedidosEmpleado(filtro)).not.toEqual(
      clavesVentas.listaPedidosEmpleado({ estado: 'pendiente', pagina: 3 }),
    );
  });

  it('obtenerTableroEntregas consulta la ruta de entregas y devuelve el tablero', async function () {
    const tablero = { asignadas: [] };
    vi.mocked(solicitar).mockResolvedValueOnce(tablero);

    const resultado = await obtenerTableroEntregas();

    expect(solicitar).toHaveBeenCalledTimes(1);
    expect(solicitar).toHaveBeenCalledWith('/ventas/entregas');
    expect(resultado).toBe(tablero);
  });

  it('obtenerDespachoEntregas consulta la ruta de despacho y devuelve el tablero', async function () {
    const despacho = {
      sinAsignar: [],
      asignados: [],
      repartidores: [{ id: 7, nombre: 'Distribuidor de prueba' }],
    };
    vi.mocked(solicitar).mockResolvedValueOnce(despacho);

    const resultado = await obtenerDespachoEntregas();

    expect(solicitar).toHaveBeenCalledTimes(1);
    expect(solicitar).toHaveBeenCalledWith('/ventas/entregas/despacho');
    expect(resultado).toBe(despacho);
  });

  it.each([
    ['asigna un repartidor', 7],
    ['reasigna a otro repartidor', 12],
    ['quita la asignación con null', null],
  ] as const)(
    'asignarEntrega %s con un PATCH y devuelve el pedido',
    async function (_caso, repartidorId) {
      const pedido = {
        numero: 15,
        estado: 'empacado',
        repartidor: repartidorId === null ? null : { id: repartidorId, nombre: 'Repartidor' },
      };
      vi.mocked(solicitar).mockResolvedValueOnce(pedido);

      const resultado = await asignarEntrega(15, repartidorId);

      expect(solicitar).toHaveBeenCalledTimes(1);
      expect(solicitar).toHaveBeenCalledWith('/ventas/entregas/15/asignacion', {
        metodo: 'PATCH',
        cuerpo: { repartidorId },
      });
      expect(resultado).toBe(pedido);
    },
  );

  it('asignarEntrega envía null explícito para quitar la asignación', async function () {
    vi.mocked(solicitar).mockResolvedValueOnce({});

    await asignarEntrega(22, null);

    const opciones = vi.mocked(solicitar).mock.calls[0][1] as { cuerpo: unknown };
    expect(JSON.stringify(opciones.cuerpo)).toBe('{"repartidorId":null}');
  });

  it.each([
    ['iniciarEntrega', iniciarEntrega, 'iniciar'],
    ['entregarPedido', entregarPedido, 'entregar'],
  ] as const)(
    '%s envía un POST a la acción del pedido y devuelve el pedido',
    async function (_nombre, accion, ruta) {
      const pedido = { numero: 15, estado: 'en_reparto' };
      vi.mocked(solicitar).mockResolvedValueOnce(pedido);

      const resultado = await accion(15);

      expect(solicitar).toHaveBeenCalledTimes(1);
      expect(solicitar).toHaveBeenCalledWith(`/ventas/entregas/15/${ruta}`, { metodo: 'POST' });
      expect(resultado).toBe(pedido);
    },
  );

  it.each([
    [
      'obtenerTableroEntregas',
      obtenerTableroEntregas,
      403,
      'No tienes permiso para realizar esta acción',
    ],
    [
      'obtenerDespachoEntregas',
      obtenerDespachoEntregas,
      403,
      'No tienes permiso para realizar esta acción',
    ],
    [
      'asignarEntrega',
      function () {
        return asignarEntrega(15, 7);
      },
      409,
      'No se puede cambiar el repartidor de un pedido que ya está en reparto',
    ],
    [
      'asignarEntrega',
      function () {
        return asignarEntrega(15, 9);
      },
      400,
      'El usuario elegido no está activo o no puede hacer entregas',
    ],
    [
      'asignarEntrega',
      function () {
        return asignarEntrega(15, null);
      },
      409,
      'Solo se puede asignar repartidor a pedidos empacados',
    ],
    [
      'iniciarEntrega',
      function () {
        return iniciarEntrega(15);
      },
      409,
      'Este pedido aún no tiene repartidor; debe asignarse uno antes de iniciar el reparto',
    ],
    [
      'entregarPedido',
      function () {
        return entregarPedido(15);
      },
      409,
      'Solo se pueden entregar pedidos en reparto',
    ],
  ] as const)('%s propaga el error %s de la api', async function (_nombre, llamar, estado, texto) {
    const error = new ErrorApi(estado, [texto]);
    vi.mocked(solicitar).mockRejectedValueOnce(error);

    await expect(llamar()).rejects.toBe(error);
  });

  it('la clave del tablero de entregas es propia y se refresca con las listas de ventas', function () {
    expect(clavesVentas.tableroEntregas).toEqual(['ventas', 'entregas', 'tablero']);
    expect(clavesVentas.tableroEntregas.slice(0, 2)).toEqual(clavesVentas.entregas);
    expect(clavesVentas.tableroEntregas.slice(0, 1)).toEqual(clavesVentas.todas);
    expect(clavesVentas.tableroEntregas[2]).not.toBe('detalle');
    expect(clavesVentas.entregas).not.toEqual(clavesVentas.porEmpacar.slice(0, 2));
    expect(clavesVentas.entregas).not.toEqual(clavesVentas.devoluciones);
  });

  it('la clave del despacho es distinta del tablero y se refresca con las listas de ventas', function () {
    expect(clavesVentas.despachoEntregas).toEqual(['ventas', 'entregas', 'despacho']);
    expect(clavesVentas.despachoEntregas.slice(0, 2)).toEqual(clavesVentas.entregas);
    expect(clavesVentas.despachoEntregas).not.toEqual(clavesVentas.tableroEntregas);
    expect(clavesVentas.despachoEntregas[2]).not.toBe('detalle');
  });

  it('ya no expone el cliente para aceptar entregas', async function () {
    const modulo: Record<string, unknown> = await import('./ventas');

    expect(modulo).not.toHaveProperty('aceptarEntrega');
  });

  it('listarDevoluciones sin filtros consulta la ruta base', async function () {
    await listarDevoluciones({});

    expect(solicitar).toHaveBeenCalledWith('/ventas/devoluciones');
  });

  it('listarDevoluciones envía todos los filtros presentes', async function () {
    await listarDevoluciones({ estado: 'rechazada', pagina: 2, porPagina: 50 });

    expect(solicitar).toHaveBeenCalledWith(
      '/ventas/devoluciones?estado=rechazada&pagina=2&porPagina=50',
    );
  });

  it.each([
    [{ estado: 'pendiente' as const }, 'estado=pendiente'],
    [{ pagina: 3 }, 'pagina=3'],
    [{ porPagina: 10 }, 'porPagina=10'],
  ])('listarDevoluciones con %j solo envía ese parámetro', async function (filtro, consulta) {
    await listarDevoluciones(filtro);

    expect(solicitar).toHaveBeenCalledWith(`/ventas/devoluciones?${consulta}`);
  });

  it('listarDevoluciones omite los filtros sin definir', async function () {
    await listarDevoluciones({ estado: undefined, pagina: undefined, porPagina: undefined });

    expect(solicitar).toHaveBeenCalledWith('/ventas/devoluciones');
  });

  it('la clave de devoluciones es propia y distinta de las de pedidos y facturas', function () {
    const filtro = { estado: 'aprobada' as const, pagina: 2 };

    expect(clavesVentas.listaDevoluciones(filtro)).toEqual([
      'ventas',
      'devoluciones',
      'lista',
      filtro,
    ]);
    expect(clavesVentas.listaDevoluciones(filtro).slice(0, 2)).toEqual(clavesVentas.devoluciones);
    expect(clavesVentas.listaDevoluciones(filtro).slice(0, 2)).not.toEqual(
      clavesVentas.listaPedidosEmpleado({}).slice(0, 2),
    );
    expect(clavesVentas.listaDevoluciones(filtro).slice(0, 2)).not.toEqual(clavesVentas.facturas);
    expect(clavesVentas.listaDevoluciones(filtro)).not.toEqual(
      clavesVentas.listaDevoluciones({ estado: 'aprobada', pagina: 3 }),
    );
  });

  it.each(['aprobada', 'rechazada'] as const)(
    'resolverDevolucion envía un POST con el estado %s y devuelve el detalle',
    async function (estado) {
      const detalle = { id: 31, estado, montoCredito: estado === 'aprobada' ? 22000 : 0 };
      vi.mocked(solicitar).mockResolvedValueOnce(detalle);

      const resultado = await resolverDevolucion(31, { estado });

      expect(solicitar).toHaveBeenCalledTimes(1);
      expect(solicitar).toHaveBeenCalledWith('/ventas/devoluciones/31/resolver', {
        metodo: 'POST',
        cuerpo: { estado },
      });
      expect(resultado).toBe(detalle);
    },
  );

  it('registrarDevolucion envía un POST al pedido con la línea, la cantidad y el motivo', async function () {
    const detalle = { id: 40, estado: 'pendiente', cantidad: 2, montoCredito: 0 };
    vi.mocked(solicitar).mockResolvedValueOnce(detalle);
    const solicitud = { pedidoDetalleId: 88, cantidad: 2, motivo: 'Llegó con la tapa rota' };

    const resultado = await registrarDevolucion(15, solicitud);

    expect(solicitar).toHaveBeenCalledTimes(1);
    expect(solicitar).toHaveBeenCalledWith('/ventas/pedidos/15/devoluciones', {
      metodo: 'POST',
      cuerpo: { pedidoDetalleId: 88, cantidad: 2, motivo: 'Llegó con la tapa rota' },
    });
    expect(resultado).toBe(detalle);
  });

  it.each([
    [409, 'Solo se puede devolver 2 unidades más de esta línea (se vendieron 4)'],
    [400, 'La línea indicada no pertenece a este pedido'],
  ])('registrarDevolucion propaga el error %s de la api', async function (estado, texto) {
    const error = new ErrorApi(estado, [texto]);
    vi.mocked(solicitar).mockRejectedValueOnce(error);

    await expect(
      registrarDevolucion(15, { pedidoDetalleId: 88, cantidad: 3, motivo: 'Rota' }),
    ).rejects.toBe(error);
  });

  it('subirFotoDevolucion envía la foto en FormData con POST y devuelve el detalle', async function () {
    const detalle = { id: 31, fotos: [{ id: 5, url: '/api/archivos/devoluciones/31/a.webp' }] };
    vi.mocked(solicitar).mockResolvedValueOnce(detalle);
    const archivo = new File(['contenido'], 'tapa.jpg', { type: 'image/jpeg' });

    const resultado = await subirFotoDevolucion(31, archivo);

    expect(solicitar).toHaveBeenCalledTimes(1);
    const [ruta, opciones] = vi.mocked(solicitar).mock.calls[0] as [
      string,
      { metodo: string; cuerpo: FormData },
    ];
    expect(ruta).toBe('/ventas/devoluciones/31/fotos');
    expect(opciones.metodo).toBe('POST');
    expect(opciones.cuerpo).toBeInstanceOf(FormData);
    expect([...opciones.cuerpo.keys()]).toEqual(['foto']);
    const enviado = opciones.cuerpo.get('foto') as File;
    expect(enviado.name).toBe('tapa.jpg');
    expect(enviado.type).toBe('image/jpeg');
    expect(await enviado.text()).toBe('contenido');
    expect(resultado).toBe(detalle);
  });

  it('eliminarFotoDevolucion envía un DELETE a la foto de la devolución y devuelve el detalle', async function () {
    const detalle = { id: 31, fotos: [{ id: 6, url: '/api/archivos/devoluciones/31/b.webp' }] };
    vi.mocked(solicitar).mockResolvedValueOnce(detalle);

    const resultado = await eliminarFotoDevolucion(31, 5);

    expect(solicitar).toHaveBeenCalledTimes(1);
    expect(solicitar).toHaveBeenCalledWith('/ventas/devoluciones/31/fotos/5', { metodo: 'DELETE' });
    expect(resultado).toBe(detalle);
  });

  it('eliminarFotoDevolucion propaga el error de la api', async function () {
    const error = new ErrorApi(409, [
      'Solo se pueden eliminar fotos de devoluciones pendientes; esta ya fue aprobada',
    ]);
    vi.mocked(solicitar).mockRejectedValueOnce(error);

    await expect(eliminarFotoDevolucion(31, 5)).rejects.toBe(error);
  });

  it('resolverDevolucion propaga el error de la api', async function () {
    const error = new ErrorApi(409, ['La devolución ya fue aprobada y no se puede cambiar']);
    vi.mocked(solicitar).mockRejectedValueOnce(error);

    await expect(resolverDevolucion(31, { estado: 'rechazada' })).rejects.toBe(error);
  });

  it.each([
    [{}, '/ventas/devoluciones/pedidos'],
    [{ busqueda: '' }, '/ventas/devoluciones/pedidos'],
    [{ busqueda: 'esquina' }, '/ventas/devoluciones/pedidos?busqueda=esquina'],
    [
      { busqueda: 'Tienda La Ñ 100% & más=1' },
      '/ventas/devoluciones/pedidos?busqueda=Tienda+La+%C3%91+100%25+%26+m%C3%A1s%3D1',
    ],
    [{ pagina: 3 }, '/ventas/devoluciones/pedidos?pagina=3'],
    [{ porPagina: 50 }, '/ventas/devoluciones/pedidos?porPagina=50'],
    [
      { busqueda: 'sur', pagina: 2, porPagina: 10 },
      '/ventas/devoluciones/pedidos?busqueda=sur&pagina=2&porPagina=10',
    ],
    [
      { busqueda: undefined, pagina: undefined, porPagina: undefined },
      '/ventas/devoluciones/pedidos',
    ],
  ])('buscarPedidosParaDevolucion con %j consulta %s', async function (filtro, ruta) {
    const pagina = { pedidos: [], total: 0, pagina: 1, porPagina: 20, totalPaginas: 0 };
    vi.mocked(solicitar).mockResolvedValueOnce(pagina);

    const resultado = await buscarPedidosParaDevolucion(filtro);

    expect(solicitar).toHaveBeenCalledTimes(1);
    expect(solicitar).toHaveBeenCalledWith(ruta);
    expect(resultado).toBe(pagina);
  });

  it('la clave de la búsqueda de pedidos para devolución depende del filtro y no choca con la del pedido', function () {
    const filtro = { busqueda: 'sur', pagina: 2 };

    expect(clavesVentas.pedidosParaDevolucion(filtro)).toEqual([
      'ventas',
      'devoluciones',
      'pedidos',
      filtro,
    ]);
    expect(clavesVentas.pedidosParaDevolucion(filtro).slice(0, 2)).toEqual(
      clavesVentas.devoluciones,
    );
    expect(clavesVentas.pedidosParaDevolucion(filtro)).not.toEqual(
      clavesVentas.pedidosParaDevolucion({ busqueda: 'sur', pagina: 3 }),
    );
    expect(clavesVentas.pedidosParaDevolucion(filtro).slice(0, 3)).not.toEqual(
      clavesVentas.pedidoParaDevolucion(15).slice(0, 3),
    );
    expect(clavesVentas.pedidosParaDevolucion(filtro).slice(0, 3)).not.toEqual(
      clavesVentas.listaDevoluciones({}).slice(0, 3),
    );
  });

  it('obtenerPedidoParaDevolucion consulta el pedido por número en la ruta de devoluciones', async function () {
    const pedido = { numero: 15, lineas: [] };
    vi.mocked(solicitar).mockResolvedValueOnce(pedido);

    const resultado = await obtenerPedidoParaDevolucion(15);

    expect(solicitar).toHaveBeenCalledTimes(1);
    expect(solicitar).toHaveBeenCalledWith('/ventas/devoluciones/pedidos/15');
    expect(resultado).toBe(pedido);
  });

  it('la clave del pedido para devolución distingue el número y pertenece al prefijo de devoluciones', function () {
    expect(clavesVentas.pedidoParaDevolucion(15)).toEqual(['ventas', 'devoluciones', 'pedido', 15]);
    expect(clavesVentas.pedidoParaDevolucion(15).slice(0, 2)).toEqual(clavesVentas.devoluciones);
    expect(clavesVentas.pedidoParaDevolucion(15)).not.toEqual(
      clavesVentas.pedidoParaDevolucion(16),
    );
    expect(clavesVentas.pedidoParaDevolucion(15)).not.toEqual(clavesVentas.devolucion(15));
    expect(clavesVentas.pedidoParaDevolucion(15).slice(0, 2)).not.toEqual(
      clavesVentas.pedido(15).slice(0, 2),
    );
  });

  it('obtenerDevolucion consulta la devolución por id', async function () {
    await obtenerDevolucion(31);

    expect(solicitar).toHaveBeenCalledWith('/ventas/devoluciones/31');
  });

  it('la clave del detalle de devolución distingue el id y pertenece al prefijo de devoluciones', function () {
    expect(clavesVentas.devolucion(31)).toEqual(['ventas', 'devoluciones', 'detalle', 31]);
    expect(clavesVentas.devolucion(31).slice(0, 2)).toEqual(clavesVentas.devoluciones);
    expect(clavesVentas.devolucion(31)).not.toEqual(clavesVentas.devolucion(32));
    expect(clavesVentas.devolucion(31).slice(0, 3)).not.toEqual(
      clavesVentas.listaDevoluciones({}).slice(0, 3),
    );
    expect(clavesVentas.devolucion(31).slice(0, 2)).not.toEqual(
      clavesVentas.pedido(31).slice(0, 2),
    );
  });

  it('listarFacturas sin filtros consulta la ruta base', async function () {
    await listarFacturas({});

    expect(solicitar).toHaveBeenCalledWith('/ventas/facturas');
  });

  it('listarFacturas envía todos los filtros presentes', async function () {
    await listarFacturas({
      estado: 'anulada',
      clienteId: 4,
      desde: '2026-10-01',
      hasta: '2026-10-31',
      pagina: 2,
      porPagina: 10,
    });

    expect(solicitar).toHaveBeenCalledWith(
      '/ventas/facturas?estado=anulada&clienteId=4&desde=2026-10-01&hasta=2026-10-31&pagina=2&porPagina=10',
    );
  });

  it.each([
    [{ estado: 'pagada' as const }, 'estado=pagada'],
    [{ clienteId: 7 }, 'clienteId=7'],
    [{ desde: '2026-10-01' }, 'desde=2026-10-01'],
    [{ hasta: '2026-10-31' }, 'hasta=2026-10-31'],
    [{ pagina: 3 }, 'pagina=3'],
    [{ porPagina: 50 }, 'porPagina=50'],
  ])('listarFacturas con %j solo envía ese parámetro', async function (filtro, consulta) {
    await listarFacturas(filtro);

    expect(solicitar).toHaveBeenCalledWith(`/ventas/facturas?${consulta}`);
  });

  it.each([[{}], [{ busqueda: '' }]])(
    'buscarClientesFacturas con %j consulta la ruta base',
    async function (filtro) {
      await buscarClientesFacturas(filtro);

      expect(solicitar).toHaveBeenCalledWith('/ventas/facturas/clientes');
    },
  );

  it.each([
    ['esquina', 'busqueda=esquina'],
    ['Tienda La Ñ', 'busqueda=Tienda+La+%C3%91'],
    ['100% & más=1', 'busqueda=100%25+%26+m%C3%A1s%3D1'],
  ])('buscarClientesFacturas codifica %j', async function (busqueda, consulta) {
    await buscarClientesFacturas({ busqueda });

    expect(solicitar).toHaveBeenCalledWith(`/ventas/facturas/clientes?${consulta}`);
  });

  it('obtenerClienteFactura consulta el cliente por id', async function () {
    await obtenerClienteFactura(4);

    expect(solicitar).toHaveBeenCalledWith('/ventas/facturas/clientes/4');
  });

  it('la clave del cliente de facturas cuelga del prefijo de facturas y distingue el id', function () {
    expect(clavesVentas.clienteFactura(4)).toEqual(['ventas', 'facturas', 'cliente', 4]);
    expect(clavesVentas.clienteFactura(4).slice(0, 2)).toEqual(clavesVentas.facturas);
    expect(clavesVentas.clienteFactura(4)).not.toEqual(clavesVentas.clienteFactura(5));
    expect(clavesVentas.clienteFactura(4).slice(0, 3)).not.toEqual(
      clavesVentas.clientesFacturas({}).slice(0, 3),
    );
  });

  it('obtenerFactura consulta el detalle por número', async function () {
    await obtenerFactura(8);

    expect(solicitar).toHaveBeenCalledWith('/ventas/facturas/8');
  });

  it('la clave del detalle de factura cuelga del prefijo de facturas y distingue el número', function () {
    expect(clavesVentas.factura(8)).toEqual(['ventas', 'facturas', 'detalle', 8]);
    expect(clavesVentas.factura(8).slice(0, 2)).toEqual(clavesVentas.facturas);
    expect(clavesVentas.factura(8)).not.toEqual(clavesVentas.factura(9));
    expect(clavesVentas.factura(8).slice(0, 3)).not.toEqual(
      clavesVentas.listaFacturas({}).slice(0, 3),
    );
    expect(clavesVentas.factura(4).slice(0, 3)).not.toEqual(
      clavesVentas.clienteFactura(4).slice(0, 3),
    );
  });

  it('facturarPedido envía un POST al pedido con la forma de pago y la versión', async function () {
    await facturarPedido(15, {
      formaPago: 'contado',
      versionEsperada: '2026-11-10T15:00:00.000Z',
    });

    expect(solicitar).toHaveBeenCalledWith('/ventas/pedidos/15/facturar', {
      metodo: 'POST',
      cuerpo: { formaPago: 'contado', versionEsperada: '2026-11-10T15:00:00.000Z' },
    });
  });

  it('facturarPedido envía el plazo de una factura financiada sin modificarlo', async function () {
    const solicitud = {
      formaPago: 'financiado' as const,
      plazoDias: 30,
      versionEsperada: '2026-11-10T15:00:00.000Z',
    };

    await facturarPedido(7, solicitud);

    expect(solicitar).toHaveBeenCalledWith('/ventas/pedidos/7/facturar', {
      metodo: 'POST',
      cuerpo: solicitud,
    });
  });

  it('facturarPedido devuelve la factura que responde la api', async function () {
    const factura = { numero: 8, estado: 'pendiente' };
    vi.mocked(solicitar).mockResolvedValueOnce(factura);

    await expect(
      facturarPedido(15, { formaPago: 'contado', versionEsperada: '2026-11-10T15:00:00.000Z' }),
    ).resolves.toBe(factura);
  });

  it('obtenerMiPedido consulta el detalle por número', async function () {
    await obtenerMiPedido(15);

    expect(solicitar).toHaveBeenCalledWith('/ventas/mis-pedidos/15');
  });

  it('las claves de mis pedidos cuelgan del prefijo de ventas', function () {
    expect(clavesVentas.misPedidos.slice(0, 1)).toEqual(clavesVentas.todas);
    expect(clavesVentas.listaMisPedidos({ estado: 'pendiente' }).slice(0, 2)).toEqual(
      clavesVentas.misPedidos,
    );
    expect(clavesVentas.miPedido(3).slice(0, 2)).toEqual(clavesVentas.misPedidos);
  });
});

describe('clientes y pedido por cliente', function () {
  const CLIENTE = {
    id: 2,
    nombre: 'Tienda La Esquina',
    telefono: '3000000101',
    direccion: 'Calle 10 # 5-20',
    tieneCuenta: false,
  };

  beforeEach(function () {
    vi.mocked(solicitar).mockReset();
    vi.mocked(solicitar).mockResolvedValue({});
  });

  it('listarClientes arma la consulta solo con los filtros presentes', async function () {
    await listarClientes({});
    await listarClientes({ busqueda: '300 000', pagina: 2, porPagina: 10 });

    expect(vi.mocked(solicitar).mock.calls).toEqual([
      ['/ventas/clientes'],
      ['/ventas/clientes?busqueda=300+000&pagina=2&porPagina=10'],
    ]);
  });

  it('crearCliente y crearPedidoPorCliente envían por POST', async function () {
    const solicitudCliente = { nombre: 'X', telefono: '3001234567', direccion: 'Calle' };
    const solicitudPedido = {
      clienteId: 2,
      lineas: [{ varianteId: 1, cantidad: 1, precioEsperado: 9900 }],
      claveIdempotencia: '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b',
    };

    await crearCliente(solicitudCliente);
    await crearPedidoPorCliente(solicitudPedido);

    expect(vi.mocked(solicitar).mock.calls).toEqual([
      ['/ventas/clientes', { metodo: 'POST', cuerpo: solicitudCliente }],
      ['/ventas/pedidos/por-cliente', { metodo: 'POST', cuerpo: solicitudPedido }],
    ]);
  });

  it('las claves de clientes cuelgan de ventas', function () {
    expect(clavesVentas.clientes).toEqual(['ventas', 'clientes']);
    expect(clavesVentas.listaClientes({ busqueda: 'a' }).slice(0, 2)).toEqual(
      clavesVentas.clientes,
    );
  });

  it('clienteRepetido devuelve el cliente cuando la forma es válida', function () {
    const error = new ErrorApi(409, ['Ya existe un cliente con ese teléfono'], {
      statusCode: 409,
      message: 'Ya existe un cliente con ese teléfono',
      error: 'Conflict',
      cliente: CLIENTE,
    });

    expect(clienteRepetido(error)).toEqual(CLIENTE);
  });

  it.each([
    ['un error que no es ErrorApi', new Error('red')],
    ['otro estado', new ErrorApi(400, ['x'], { cliente: CLIENTE })],
    ['sin datos', new ErrorApi(409, ['x'])],
    ['sin cliente', new ErrorApi(409, ['x'], { message: 'x' })],
    ['un cliente incompleto', new ErrorApi(409, ['x'], { cliente: { ...CLIENTE, id: '2' } })],
    ['un cliente sin tieneCuenta', new ErrorApi(409, ['x'], { cliente: { id: 2, nombre: 'A' } })],
  ])('con %s devuelve null', function (_caso, error) {
    expect(clienteRepetido(error)).toBeNull();
  });
});

describe('edición y cancelación', function () {
  const SOLICITUD = {
    lineas: [{ varianteId: 1, cantidad: 2, precioEsperado: 9900 }],
    versionEsperada: '2026-10-14T15:00:00.000Z',
  };

  beforeEach(function () {
    vi.mocked(solicitar).mockReset();
    vi.mocked(solicitar).mockResolvedValue({});
  });

  it('usa las rutas del cliente y de los empleados', async function () {
    await editarMiPedido(3, SOLICITUD);
    await cancelarMiPedido(3, { versionEsperada: SOLICITUD.versionEsperada });
    await obtenerPedido(4);
    await editarPedido(4, SOLICITUD);
    await cancelarPedido(4, { motivo: 'Sin stock', versionEsperada: SOLICITUD.versionEsperada });

    expect(vi.mocked(solicitar).mock.calls).toEqual([
      ['/ventas/mis-pedidos/3', { metodo: 'PUT', cuerpo: SOLICITUD }],
      [
        '/ventas/mis-pedidos/3/cancelar',
        { metodo: 'POST', cuerpo: { versionEsperada: SOLICITUD.versionEsperada } },
      ],
      ['/ventas/pedidos/4'],
      ['/ventas/pedidos/4', { metodo: 'PUT', cuerpo: SOLICITUD }],
      [
        '/ventas/pedidos/4/cancelar',
        {
          metodo: 'POST',
          cuerpo: { motivo: 'Sin stock', versionEsperada: SOLICITUD.versionEsperada },
        },
      ],
    ]);
    expect(clavesVentas.pedido(4)).toEqual(['ventas', 'pedidos', 'detalle', 4]);
  });

  it('pedidoActualDeConflicto devuelve el pedido del 409 de versión', function () {
    const pedido = { numero: 3, estado: 'pendiente', version: 'v2', lineas: [] };
    const error = new ErrorApi(409, ['El pedido cambió'], {
      statusCode: 409,
      message: 'El pedido cambió',
      error: 'Conflict',
      pedido,
    });

    expect(pedidoActualDeConflicto(error)).toEqual(pedido);
  });

  it.each([
    ['un error que no es ErrorApi', new Error('x')],
    ['otro estado', new ErrorApi(400, ['x'], { pedido: { numero: 3 } })],
    ['sin pedido', new ErrorApi(409, ['x'], { lineas: [] })],
    [
      'un pedido sin versión',
      new ErrorApi(409, ['x'], { pedido: { numero: 3, estado: 'x', lineas: [] } }),
    ],
    [
      'un pedido sin líneas',
      new ErrorApi(409, ['x'], { pedido: { numero: 3, estado: 'x', version: 'v' } }),
    ],
  ])('pedidoActualDeConflicto con %s devuelve null', function (_caso, error) {
    expect(pedidoActualDeConflicto(error)).toBeNull();
  });
});
