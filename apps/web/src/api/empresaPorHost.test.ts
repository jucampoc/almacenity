import {
  listarCatalogo,
  listarCategoriasCatalogo,
  listarVariantesCarrito,
  obtenerProductoCatalogo,
} from './catalogo';
import { obtenerConfiguracionPublica } from './configuracion';
import { ErrorApi } from './cliente';
import { guardarCarrito, leerCarrito } from '../carrito/almacenamiento';
import { crearLineaCarrito } from '../pruebas/catalogo';
import { obtenerClaveIdempotencia } from '../pedidos/claveIdempotencia';
import { guardarToken, leerToken } from '../sesion/almacenamiento';

interface PeticionHecha {
  url: string;
  metodo: string;
  encabezados: Record<string, string>;
  cuerpo: unknown;
}

const ENCABEZADOS_PERMITIDOS = ['accept', 'authorization', 'content-type'];

function crearAlmacen(): Storage {
  const datos = new Map<string, string>();
  return {
    get length() {
      return datos.size;
    },
    clear: function () {
      datos.clear();
    },
    getItem: function (clave: string) {
      return datos.get(clave) ?? null;
    },
    key: function (indice: number) {
      return [...datos.keys()][indice] ?? null;
    },
    removeItem: function (clave: string) {
      datos.delete(clave);
    },
    setItem: function (clave: string, valor: string) {
      datos.set(clave, valor);
    },
  };
}

describe('la empresa sale del host de la página, no de la web', function () {
  const peticiones: PeticionHecha[] = [];

  beforeEach(function () {
    peticiones.length = 0;
    localStorage.clear();
    vi.stubGlobal(
      'fetch',
      vi.fn(function (url: string, init: RequestInit = {}) {
        peticiones.push({
          url,
          metodo: init.method ?? 'GET',
          encabezados: Object.fromEntries(new Headers(init.headers).entries()),
          cuerpo: init.body,
        });
        return Promise.resolve(
          new Response(JSON.stringify([]), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }),
    );
  });

  afterEach(function () {
    vi.unstubAllGlobals();
  });

  it('las rutas públicas van al mismo origen de la página, sin host ni empresa propios', async function () {
    guardarToken('token.de.prueba');
    await listarCategoriasCatalogo();
    await listarCatalogo({
      busqueda: 'empresaId=2',
      categoriaId: 3,
      soloDisponibles: true,
      pagina: 2,
      porPagina: 12,
    });
    await obtenerProductoCatalogo(7);
    await listarVariantesCarrito([1, 2]);
    await obtenerConfiguracionPublica();

    expect(
      peticiones.map(function (peticion) {
        return peticion.url;
      }),
    ).toEqual([
      '/api/catalogo/categorias',
      '/api/catalogo/productos?busqueda=empresaId%3D2&categoriaId=3&soloDisponibles=true&pagina=2&porPagina=12',
      '/api/catalogo/productos/7',
      '/api/catalogo/variantes?ids=1,2',
      '/api/configuracion/publica',
    ]);
    for (const peticion of peticiones) {
      expect(peticion.url.startsWith('/api/')).toBe(true);
      expect(new URL(peticion.url, 'http://ejemplo.invalido').searchParams.has('empresaId')).toBe(
        false,
      );
      expect(peticion.metodo).toBe('GET');
      expect(peticion.cuerpo).toBeUndefined();
      for (const encabezado of Object.keys(peticion.encabezados)) {
        expect(ENCABEZADOS_PERMITIDOS).toContain(encabezado);
      }
    }
  });

  it('un subdominio sin empresa muestra el 404 de la API, sin pedir otra empresa', async function () {
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response(JSON.stringify({ statusCode: 404, message: 'La empresa no existe' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const error = await listarCategoriasCatalogo().catch(function (motivo: unknown) {
      return motivo;
    });

    expect(error).toBeInstanceOf(ErrorApi);
    expect(error).toMatchObject({ estado: 404, mensajes: ['La empresa no existe'] });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(vi.mocked(fetch).mock.calls[0][0]).toBe('/api/catalogo/categorias');
  });
});

describe('cada subdominio guarda sus datos en su propio origen', function () {
  const origenes = {
    tienda: { local: crearAlmacen(), sesion: crearAlmacen() },
    bodega: { local: crearAlmacen(), sesion: crearAlmacen() },
  };

  function abrir(origen: keyof typeof origenes) {
    vi.stubGlobal('localStorage', origenes[origen].local);
    vi.stubGlobal('sessionStorage', origenes[origen].sesion);
  }

  afterEach(function () {
    vi.unstubAllGlobals();
  });

  it('el carrito, la sesión y la clave de pedido de un subdominio no aparecen en el otro', function () {
    abrir('tienda');
    guardarCarrito([crearLineaCarrito({ varianteId: 11, nombre: 'Producto de la tienda' })]);
    guardarToken('token.de.la.tienda');
    const claveTienda = obtenerClaveIdempotencia('firma-carrito');

    abrir('bodega');
    expect(leerCarrito()).toEqual([]);
    expect(leerToken()).toBeNull();
    expect(obtenerClaveIdempotencia('firma-carrito')).not.toBe(claveTienda);

    abrir('tienda');
    expect(
      leerCarrito().map(function (linea) {
        return linea.nombre;
      }),
    ).toEqual(['Producto de la tienda']);
    expect(leerToken()).toBe('token.de.la.tienda');
    expect(obtenerClaveIdempotencia('firma-carrito')).toBe(claveTienda);
  });

  it('la web no guarda datos en cookies, que podrían compartirse entre subdominios', function () {
    abrir('tienda');
    guardarCarrito([crearLineaCarrito()]);
    guardarToken('token.de.la.tienda');
    obtenerClaveIdempotencia('firma-carrito');

    expect(document.cookie).toBe('');
  });
});
