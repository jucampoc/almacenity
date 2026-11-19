import { ErrorApi } from './cliente';
import {
  asignarUbicacion,
  clavesInventario,
  crearCuarto,
  crearUbicacion,
  editarUbicacion,
  listarCuartos,
  renombrarCuarto,
  eliminarCategoria,
  moverProductosCategoria,
  productosDeConflicto,
  renombrarCategoria,
  listarMovimientos,
  listarProductos,
  quitarUbicacion,
} from './inventario';

function crearRespuesta(cuerpo: unknown): Response {
  return new Response(JSON.stringify(cuerpo), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('api de inventario', function () {
  const fetchSimulado = vi.fn<typeof fetch>();

  beforeEach(function () {
    fetchSimulado.mockReset();
    fetchSimulado.mockImplementation(function () {
      return Promise.resolve(crearRespuesta([]));
    });
    vi.stubGlobal('fetch', fetchSimulado);
  });

  afterEach(function () {
    vi.unstubAllGlobals();
  });

  it('listarProductos envía ubicacionId y sinUbicacion en la URL', async function () {
    await listarProductos({ activo: true, ubicacionId: 3 });
    await listarProductos({ activo: true, sinUbicacion: true });

    expect(fetchSimulado.mock.calls[0][0]).toBe(
      '/api/inventario/productos?activo=true&ubicacionId=3',
    );
    expect(fetchSimulado.mock.calls[1][0]).toBe(
      '/api/inventario/productos?activo=true&sinUbicacion=true',
    );
  });

  it('asignarUbicacion usa PUT con el cuerpo y quitarUbicacion usa DELETE', async function () {
    await asignarUbicacion(6, { cuarto: 'Cuarto 1', caja: 'Caja 2' });
    await quitarUbicacion(6);

    const [urlAsignar, opcionesAsignar] = fetchSimulado.mock.calls[0];
    expect(urlAsignar).toBe('/api/inventario/productos/6/ubicacion');
    expect(opcionesAsignar?.method).toBe('PUT');
    expect(opcionesAsignar?.body).toBe(JSON.stringify({ cuarto: 'Cuarto 1', caja: 'Caja 2' }));
    const [urlQuitar, opcionesQuitar] = fetchSimulado.mock.calls[1];
    expect(urlQuitar).toBe('/api/inventario/productos/6/ubicacion');
    expect(opcionesQuitar?.method).toBe('DELETE');
  });

  it('las operaciones de cuartos y ubicaciones usan sus rutas, métodos y cuerpos', async function () {
    await listarCuartos();
    await crearCuarto({ nombre: 'Bodega' });
    await renombrarCuarto(4, { nombre: 'Bodega alta' });
    await crearUbicacion({ cuartoId: 4, caja: 'Caja 1' });
    await editarUbicacion(9, { cuartoId: 4, caja: 'Caja 2' });

    expect(
      fetchSimulado.mock.calls.map(function ([url, opciones]) {
        return [url, opciones?.method, opciones?.body];
      }),
    ).toEqual([
      ['/api/inventario/cuartos', 'GET', undefined],
      ['/api/inventario/cuartos', 'POST', JSON.stringify({ nombre: 'Bodega' })],
      ['/api/inventario/cuartos/4', 'PATCH', JSON.stringify({ nombre: 'Bodega alta' })],
      ['/api/inventario/ubicaciones', 'POST', JSON.stringify({ cuartoId: 4, caja: 'Caja 1' })],
      ['/api/inventario/ubicaciones/9', 'PATCH', JSON.stringify({ cuartoId: 4, caja: 'Caja 2' })],
    ]);
    expect(clavesInventario.cuartos).toEqual(['inventario', 'cuartos']);
    expect(clavesInventario.cuartos).not.toEqual(clavesInventario.ubicaciones);
  });

  it('listarMovimientos envía los filtros y el cursor en la URL', async function () {
    await listarMovimientos(7, {});
    await listarMovimientos(7, {
      varianteId: 8,
      tipo: 'salida',
      desde: '2026-10-01',
      hasta: '2026-10-07',
      cursor: 'abc_-1',
    });

    expect(fetchSimulado.mock.calls[0][0]).toBe('/api/inventario/productos/7/movimientos');
    expect(fetchSimulado.mock.calls[1][0]).toBe(
      '/api/inventario/productos/7/movimientos?varianteId=8&tipo=salida&desde=2026-10-01&hasta=2026-10-07&cursor=abc_-1',
    );
  });

  it('renombra, mueve y elimina categorías con el método y la ruta correctos', async function () {
    fetchSimulado.mockImplementation(function () {
      return Promise.resolve(crearRespuesta({}));
    });

    await renombrarCategoria(3, { nombre: 'Jardinería' });
    await moverProductosCategoria(3, { categoriaDestinoId: 5 });
    fetchSimulado.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await eliminarCategoria(3);

    const llamadas = fetchSimulado.mock.calls.map(function ([url, inicializacion]) {
      return [url, inicializacion?.method, inicializacion?.body];
    });
    expect(llamadas).toEqual([
      ['/api/inventario/categorias/3', 'PATCH', '{"nombre":"Jardinería"}'],
      ['/api/inventario/categorias/3/mover-productos', 'POST', '{"categoriaDestinoId":5}'],
      ['/api/inventario/categorias/3', 'DELETE', undefined],
    ]);
  });
});

describe('productosDeConflicto', function () {
  it('lee el conteo del 409 de categoría con productos', function () {
    const error = new ErrorApi(409, ['La categoría tiene 4 productos.'], {
      statusCode: 409,
      message: 'La categoría tiene 4 productos.',
      error: 'Conflict',
      productos: 4,
    });

    expect(productosDeConflicto(error)).toBe(4);
  });

  it.each([
    ['un error que no es ErrorApi', new Error('x')],
    ['otro estado', new ErrorApi(400, ['x'], { productos: 4 })],
    ['sin datos', new ErrorApi(409, ['x'])],
    ['un conteo que no es número', new ErrorApi(409, ['x'], { productos: '4' })],
    ['un conteo negativo', new ErrorApi(409, ['x'], { productos: -1 })],
    ['sin conteo', new ErrorApi(409, ['La categoría ya existe'], { message: 'x' })],
  ])('con %s devuelve null', function (_caso, error) {
    expect(productosDeConflicto(error)).toBeNull();
  });
});
