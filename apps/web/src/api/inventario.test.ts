import {
  asignarUbicacion,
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
});
