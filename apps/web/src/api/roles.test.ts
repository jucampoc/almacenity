import {
  actualizarRol,
  crearRol,
  eliminarRol,
  listarRoles,
  obtenerCatalogoPermisos,
  obtenerRol,
} from './roles';

function crearRespuesta(cuerpo: unknown, estado = 200): Response {
  return new Response(estado === 204 ? null : JSON.stringify(cuerpo), {
    status: estado,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('api de roles', function () {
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

  it('usa las rutas, métodos y cuerpos de la api de roles', async function () {
    await listarRoles();
    await obtenerRol(6);
    await crearRol({ nombre: 'Bodega nocturna', permisos: ['productos.ver'] });
    await actualizarRol(6, { permisos: [], versionEsperada: '2026-11-20T10:00:00.000Z' });
    fetchSimulado.mockResolvedValueOnce(crearRespuesta(null, 204));
    await eliminarRol(6);
    await obtenerCatalogoPermisos();

    const llamadas = fetchSimulado.mock.calls.map(function ([url, opciones]) {
      return [url, opciones?.method ?? 'GET', opciones?.body ?? null];
    });
    expect(llamadas).toEqual([
      ['/api/seguridad/roles', 'GET', null],
      ['/api/seguridad/roles/6', 'GET', null],
      [
        '/api/seguridad/roles',
        'POST',
        JSON.stringify({ nombre: 'Bodega nocturna', permisos: ['productos.ver'] }),
      ],
      [
        '/api/seguridad/roles/6',
        'PATCH',
        JSON.stringify({ permisos: [], versionEsperada: '2026-11-20T10:00:00.000Z' }),
      ],
      ['/api/seguridad/roles/6', 'DELETE', null],
      ['/api/seguridad/permisos/catalogo', 'GET', null],
    ]);
  });
});
