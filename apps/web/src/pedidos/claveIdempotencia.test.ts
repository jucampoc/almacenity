import { crearLineaCarrito } from '../pruebas/catalogo';
import {
  CLAVE_IDEMPOTENCIA,
  claveIdempotenciaEmpleado,
  descartarClaveIdempotencia,
  firmaCarrito,
  firmaPedidoPorCliente,
  obtenerClaveIdempotencia,
} from './claveIdempotencia';

const PATRON_UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const ESCOBA = crearLineaCarrito({ cantidad: 2 });
const TOALLA = crearLineaCarrito({ varianteId: 8, precio: 22000, cantidad: 1 });

describe('clave de idempotencia', function () {
  beforeEach(function () {
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it('genera un UUID v4 y lo guarda en sessionStorage con la firma del carrito', function () {
    const firma = firmaCarrito([ESCOBA]);

    const clave = obtenerClaveIdempotencia(firma);

    expect(clave).toMatch(PATRON_UUID_V4);
    expect(JSON.parse(sessionStorage.getItem(CLAVE_IDEMPOTENCIA) as string)).toEqual({
      clave,
      firma,
    });
  });

  it('el reintento con el mismo carrito usa la misma clave', function () {
    const primera = obtenerClaveIdempotencia(firmaCarrito([ESCOBA, TOALLA]));

    expect(obtenerClaveIdempotencia(firmaCarrito([TOALLA, ESCOBA]))).toBe(primera);
  });

  it.each([
    ['la cantidad', { ...ESCOBA, cantidad: 3 }],
    ['el precio', { ...ESCOBA, precio: 9950 }],
    ['la variante', { ...ESCOBA, varianteId: 2 }],
  ])('si cambia %s del carrito genera una clave nueva', function (_caso, cambiada) {
    const primera = obtenerClaveIdempotencia(firmaCarrito([ESCOBA]));

    expect(obtenerClaveIdempotencia(firmaCarrito([cambiada]))).not.toBe(primera);
  });

  it('la firma ignora las líneas no disponibles', function () {
    expect(firmaCarrito([ESCOBA, { ...TOALLA, noDisponible: true }])).toBe(firmaCarrito([ESCOBA]));
  });

  it('descartar la clave hace que la siguiente confirmación use una nueva', function () {
    const firma = firmaCarrito([ESCOBA]);
    const primera = obtenerClaveIdempotencia(firma);

    descartarClaveIdempotencia();

    expect(sessionStorage.getItem(CLAVE_IDEMPOTENCIA)).toBeNull();
    expect(obtenerClaveIdempotencia(firma)).not.toBe(primera);
  });

  it('ignora un valor guardado dañado', function () {
    sessionStorage.setItem(CLAVE_IDEMPOTENCIA, '{dañado');

    expect(obtenerClaveIdempotencia(firmaCarrito([ESCOBA]))).toMatch(PATRON_UUID_V4);
  });

  it('si sessionStorage falla igual devuelve una clave', function () {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(function () {
      throw new Error('bloqueado');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function () {
      throw new Error('bloqueado');
    });

    expect(obtenerClaveIdempotencia(firmaCarrito([ESCOBA]))).toMatch(PATRON_UUID_V4);
    expect(descartarClaveIdempotencia).not.toThrow();
  });

  it('sin crypto.randomUUID (http en la red local) genera un UUID v4 con getRandomValues', function () {
    const original = crypto.randomUUID;
    Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true });
    try {
      expect(obtenerClaveIdempotencia(firmaCarrito([ESCOBA]))).toMatch(PATRON_UUID_V4);
    } finally {
      Object.defineProperty(crypto, 'randomUUID', { value: original, configurable: true });
    }
  });

  describe('pedido a nombre de un cliente', function () {
    it('la firma incluye el cliente', function () {
      expect(firmaPedidoPorCliente(2, [ESCOBA])).not.toBe(firmaPedidoPorCliente(3, [ESCOBA]));
      expect(firmaPedidoPorCliente(2, [ESCOBA, TOALLA])).toBe(
        firmaPedidoPorCliente(2, [TOALLA, ESCOBA]),
      );
    });

    it('usa un almacén por empleado distinto del carrito del cliente', function () {
      const almacen = claveIdempotenciaEmpleado(4);
      const delCliente = obtenerClaveIdempotencia(firmaCarrito([ESCOBA]));
      const delEmpleado = obtenerClaveIdempotencia(firmaPedidoPorCliente(2, [ESCOBA]), almacen);

      expect(almacen).toBe('almacenity.pedido-empleado.clave.4');
      expect(delEmpleado).not.toBe(delCliente);
      expect(obtenerClaveIdempotencia(firmaCarrito([ESCOBA]))).toBe(delCliente);
      expect(obtenerClaveIdempotencia(firmaPedidoPorCliente(2, [ESCOBA]), almacen)).toBe(
        delEmpleado,
      );

      descartarClaveIdempotencia(almacen);

      expect(sessionStorage.getItem(almacen)).toBeNull();
      expect(sessionStorage.getItem(CLAVE_IDEMPOTENCIA)).not.toBeNull();
    });
  });
});
