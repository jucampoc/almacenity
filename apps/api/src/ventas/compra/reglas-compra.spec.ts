import { urlDeCompraCentral, urlDeResultado, urlDeTienda } from './reglas-compra';

describe('urlDeTienda', function () {
  it('usa el protocolo y el puerto del origen central con el subdominio de la tienda', function () {
    expect(urlDeTienda('https://app.almacenity.com', 'almacenity.com', 'bodega')).toBe(
      'https://bodega.almacenity.com',
    );
    expect(urlDeTienda('http://app.localhost:5173', 'localhost', 'tienda-1')).toBe(
      'http://tienda-1.localhost:5173',
    );
  });

  it.each([
    ['sin dominio público', '', 'bodega'],
    ['sin subdominio', 'almacenity.com', null],
    ['con otro host', 'almacenity.com', 'malo.com/'],
    ['con puntos', 'almacenity.com', 'a.b'],
    ['con credenciales', 'almacenity.com', 'x@evil'],
    ['con guion inicial', 'almacenity.com', '-bodega'],
  ])(
    'no construye una URL %s',
    function (_caso: string, dominio: string, subdominio: string | null) {
      expect(urlDeTienda('https://app.almacenity.com', dominio, subdominio)).toBeNull();
    },
  );
});

describe('urlDeCompraCentral y urlDeResultado', function () {
  it('ponen el token en el fragmento y el código de empresa en la consulta', function () {
    const url = new URL(urlDeCompraCentral('https://app.almacenity.com', 'bodega', 'tok_en-1'));
    expect(url.origin).toBe('https://app.almacenity.com');
    expect(url.pathname).toBe('/comprar');
    expect(url.searchParams.get('empresa')).toBe('bodega');
    expect(url.hash).toBe('#tok_en-1');
  });

  it('el resultado vuelve solo a la ruta de resultado de la tienda dada', function () {
    const url = new URL(urlDeResultado('https://bodega.almacenity.com', 'codigo-1'));
    expect(url.origin).toBe('https://bodega.almacenity.com');
    expect(url.pathname).toBe('/catalogo/resultado');
    expect(url.hash).toBe('#codigo-1');
  });
});
