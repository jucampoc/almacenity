import type { LineaCarrito } from './lineas';
import { construirMensajePedido, enlaceWhatsApp } from './whatsapp';

function linea(cambios: Partial<LineaCarrito>): LineaCarrito {
  return {
    varianteId: 1,
    productoId: 1,
    codigo: 'P-001',
    nombre: 'Escoba plástica',
    variante: null,
    codigoVariante: null,
    precio: 9900,
    disponible: 40,
    fotoMiniatura: null,
    cantidad: 1,
    noDisponible: false,
    ...cambios,
  };
}

const TOALLA = linea({
  varianteId: 8,
  productoId: 7,
  codigo: 'P-007',
  nombre: 'Toalla de baño',
  variante: 'Azul',
  codigoVariante: 'TOA-AZ',
  precio: 22000,
  cantidad: 2,
});
const ESCOBA = linea({});
const OLLA_RETIRADA = linea({
  varianteId: 3,
  codigo: 'P-003',
  nombre: 'Olla de aluminio',
  noDisponible: true,
});
const CATALOGO = `${window.location.origin}/catalogo`;

describe('construirMensajePedido', function () {
  it('arma el mensaje completo sin nombre, con variante, códigos, total y nota final', function () {
    expect(construirMensajePedido([TOALLA, ESCOBA, OLLA_RETIRADA], 53900)).toBe(
      [
        'Hola, quiero hacer este pedido:',
        '',
        '1. P-007 · TOA-AZ · Toalla de baño (Azul)',
        '   2 × $ 22.000 = $ 44.000',
        '2. P-001 · Escoba plástica',
        '   1 × $ 9.900 = $ 9.900',
        '',
        '*Total: $ 53.900*',
        '',
        'Disponibilidad sujeta a confirmación.',
        `Catálogo: ${CATALOGO}`,
      ].join('\n'),
    );
  });

  it('saluda con el nombre si se da y lo recorta', function () {
    const mensaje = construirMensajePedido([ESCOBA], 9900, '  Ana Pérez  ');

    expect(mensaje.split('\n')[0]).toBe('Hola, soy Ana Pérez y quiero hacer este pedido:');
  });

  it('un nombre vacío usa el saludo general', function () {
    expect(construirMensajePedido([ESCOBA], 9900, '   ').split('\n')[0]).toBe(
      'Hola, quiero hacer este pedido:',
    );
  });

  it('excluye las líneas no disponibles y usa solo espacios normales', function () {
    const mensaje = construirMensajePedido([ESCOBA, OLLA_RETIRADA], 9900);

    expect(mensaje).not.toContain('Olla');
    expect(mensaje).not.toMatch(/\u00a0/);
    expect(mensaje).toContain('1. P-001 · Escoba plástica');
  });

  it('calcula los subtotales con decimales sin errores de coma flotante', function () {
    const mensaje = construirMensajePedido([linea({ precio: 0.1, cantidad: 3 })], 0.3);

    expect(mensaje).toContain('3 × $ 0,1 = $ 0,3');
    expect(mensaje).toContain('*Total: $ 0,3*');
  });
});

describe('enlaceWhatsApp', function () {
  it('usa wa.me con el número sin "+" ni espacios', function () {
    expect(enlaceWhatsApp('+57 313 278 8496', 'Hola')).toBe('https://wa.me/573132788496?text=Hola');
  });

  it('codifica el mensaje y tildes, ñ, $, saltos de línea y × sobreviven', function () {
    const mensaje = 'Hola, soy Ñandú: 2 × $ 9.900\nAlgodón · año';

    const enlace = enlaceWhatsApp('573132788496', mensaje);
    const url = new URL(enlace);

    expect(enlace).not.toMatch(/[\s$×ñáó\n]/);
    expect(url.origin + url.pathname).toBe('https://wa.me/573132788496');
    expect(url.searchParams.get('text')).toBe(mensaje);
    expect(decodeURIComponent(enlace.split('?text=')[1])).toBe(mensaje);
  });
});
