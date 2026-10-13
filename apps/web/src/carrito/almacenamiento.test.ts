import {
  CLAVE_CARRITO,
  guardarCarrito,
  interpretarCarrito,
  leerCarrito,
  serializarCarrito,
  VERSION_CARRITO,
} from './almacenamiento';
import type { LineaCarrito } from './lineas';

const LINEA: LineaCarrito = {
  varianteId: 8,
  productoId: 7,
  codigo: 'P-007',
  nombre: 'Toalla de baño',
  variante: 'Azul',
  codigoVariante: null,
  precio: 22000,
  disponible: 2,
  fotoMiniatura: null,
  cantidad: 1,
  noDisponible: false,
};

describe('almacenamiento del carrito', function () {
  beforeEach(function () {
    localStorage.clear();
  });

  it('guarda con versión en almacenity.carrito y lo restaura', function () {
    guardarCarrito([LINEA]);

    expect(JSON.parse(localStorage.getItem(CLAVE_CARRITO) as string)).toEqual({
      version: VERSION_CARRITO,
      lineas: [LINEA],
    });
    expect(VERSION_CARRITO).toBe(1);
    expect(leerCarrito()).toEqual([LINEA]);
  });

  it('un carrito vacío borra la clave', function () {
    guardarCarrito([LINEA]);
    guardarCarrito([]);

    expect(localStorage.getItem(CLAVE_CARRITO)).toBeNull();
  });

  it('ignora otra versión, un formato corrupto y líneas inválidas', function () {
    expect(interpretarCarrito(JSON.stringify({ version: 2, lineas: [LINEA] }))).toEqual([]);
    expect(interpretarCarrito('{no es json')).toEqual([]);
    expect(interpretarCarrito(null)).toEqual([]);
    expect(
      interpretarCarrito(
        JSON.stringify({
          version: 1,
          lineas: [LINEA, { varianteId: 'x' }, { ...LINEA, cantidad: 0 }],
        }),
      ),
    ).toEqual([LINEA]);
    expect(serializarCarrito([])).toBe('{"version":1,"lineas":[]}');
  });

  it('si localStorage falla devuelve un carrito vacío sin lanzar', function () {
    const leer = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(function () {
      throw new Error('bloqueado');
    });
    const escribir = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function () {
      throw new Error('lleno');
    });

    expect(leerCarrito()).toEqual([]);
    expect(function () {
      guardarCarrito([LINEA]);
    }).not.toThrow();

    leer.mockRestore();
    escribir.mockRestore();
  });
});
