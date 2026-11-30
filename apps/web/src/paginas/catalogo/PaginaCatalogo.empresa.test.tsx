import { cleanup, screen } from '@testing-library/react';
import type { PaginaCatalogo } from '@almacenity/tipos';
import { crearPagina, crearProductoCatalogo, renderizarConProveedor } from '../../pruebas/catalogo';

interface RespuestasEmpresa {
  categorias: { id: number; nombre: string }[];
  productos: PaginaCatalogo;
}

const TIENDA: RespuestasEmpresa = {
  categorias: [{ id: 1, nombre: 'Aseo' }],
  productos: crearPagina([
    crearProductoCatalogo({ id: 1, codigo: 'T-001', nombre: 'Jabón de la tienda' }),
  ]),
};

const BODEGA: RespuestasEmpresa = {
  categorias: [{ id: 9, nombre: 'Herramientas' }],
  productos: crearPagina([
    crearProductoCatalogo({ id: 9, codigo: 'B-009', nombre: 'Martillo de la bodega' }),
  ]),
};

function respuestaJson(estado: number, cuerpo: unknown): Response {
  return new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: { 'Content-Type': 'application/json' },
  });
}

function apiDeEmpresa(respuestas: RespuestasEmpresa | null) {
  return vi.fn(function (url: string) {
    if (!respuestas) {
      return Promise.resolve(
        respuestaJson(404, { statusCode: 404, message: 'La empresa no existe' }),
      );
    }
    if (url.startsWith('/api/catalogo/categorias')) {
      return Promise.resolve(respuestaJson(200, respuestas.categorias));
    }
    return Promise.resolve(respuestaJson(200, respuestas.productos));
  });
}

describe('catálogo público según la empresa del host', function () {
  beforeEach(function () {
    localStorage.clear();
  });

  afterEach(function () {
    vi.unstubAllGlobals();
  });

  it('cada carga muestra solo el catálogo que la API devuelve para su host', async function () {
    vi.stubGlobal('fetch', apiDeEmpresa(TIENDA));
    renderizarConProveedor('/catalogo');

    expect(await screen.findByText('Jabón de la tienda')).toBeInTheDocument();
    expect(screen.queryByText('Martillo de la bodega')).not.toBeInTheDocument();
    cleanup();

    vi.stubGlobal('fetch', apiDeEmpresa(BODEGA));
    renderizarConProveedor('/catalogo');

    expect(await screen.findByText('Martillo de la bodega')).toBeInTheDocument();
    expect(screen.queryByText('Jabón de la tienda')).not.toBeInTheDocument();
  });

  it('un subdominio sin empresa muestra el error de la API y no otro catálogo', async function () {
    const api = apiDeEmpresa(null);
    vi.stubGlobal('fetch', api);
    renderizarConProveedor('/catalogo');

    expect((await screen.findAllByText('La empresa no existe')).length).toBeGreaterThan(0);
    expect(screen.queryByText('Jabón de la tienda')).not.toBeInTheDocument();
    for (const [url] of api.mock.calls) {
      expect(url).not.toMatch(/empresa/i);
    }
  });
});
