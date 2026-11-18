import type { PaginaFacturasPorCobrar, RespuestaRegistrarPago } from '@almacenity/tipos';
import { ErrorApi, MENSAJE_SIN_CONEXION, mensajesDeError } from './cliente';
import { clavesFinanzas, listarFacturasPorCobrar, registrarPago } from './finanzas';

const FACTURA = {
  numero: 31,
  fecha: '2026-11-10T15:30:00.000Z',
  fechaVencimiento: '2026-12-10T04:59:59.999Z',
  total: 100000,
  saldo: 80000,
  cliente: { id: 4, nombre: 'Tienda La Esquina' },
  pedido: { numero: 57 },
  pagosPendientes: 25000.5,
  disponible: 54999.5,
};

const PAGINA: PaginaFacturasPorCobrar = {
  facturas: [FACTURA],
  total: 1,
  pagina: 1,
  porPagina: 20,
  totalPaginas: 1,
};

const RESPUESTA_PAGO: RespuestaRegistrarPago = {
  pago: {
    id: 9,
    monto: 25000.5,
    medio: 'efectivo',
    confirmado: false,
    fecha: '2026-11-18T16:00:00.000Z',
  },
  factura: FACTURA,
};

const CLAVE = '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b';

function crearRespuesta(cuerpo: unknown, estado = 200): Response {
  return new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('api de finanzas', function () {
  const fetchSimulado = vi.fn<typeof fetch>();

  beforeEach(function () {
    fetchSimulado.mockReset();
    fetchSimulado.mockImplementation(function () {
      return Promise.resolve(crearRespuesta(PAGINA));
    });
    vi.stubGlobal('fetch', fetchSimulado);
  });

  afterEach(function () {
    vi.unstubAllGlobals();
  });

  function llamada(indice = 0) {
    const [url, opciones] = fetchSimulado.mock.calls[indice];
    return { url, opciones: opciones as RequestInit };
  }

  describe('listarFacturasPorCobrar', function () {
    it('consulta la ruta con GET y devuelve la página', async function () {
      const resultado = await listarFacturasPorCobrar();

      expect(fetchSimulado).toHaveBeenCalledTimes(1);
      expect(llamada().url).toBe('/api/finanzas/cobros/facturas');
      expect(llamada().opciones.method).toBe('GET');
      expect(llamada().opciones.body).toBeUndefined();
      expect(resultado).toEqual(PAGINA);
    });

    it.each([
      ['sin filtro', {}, '/api/finanzas/cobros/facturas'],
      ['solo pagina', { pagina: 2 }, '/api/finanzas/cobros/facturas?pagina=2'],
      ['solo porPagina', { porPagina: 50 }, '/api/finanzas/cobros/facturas?porPagina=50'],
      [
        'ambos',
        { pagina: 3, porPagina: 10 },
        '/api/finanzas/cobros/facturas?pagina=3&porPagina=10',
      ],
      [
        'ceros, que la api valida',
        { pagina: 0, porPagina: 0 },
        '/api/finanzas/cobros/facturas?pagina=0&porPagina=0',
      ],
      [
        'valores indefinidos',
        { pagina: undefined, porPagina: undefined },
        '/api/finanzas/cobros/facturas',
      ],
    ])('envía solo los parámetros con valor: %s', async function (_caso, filtro, url) {
      await listarFacturasPorCobrar(filtro);

      expect(llamada().url).toBe(url);
    });

    it.each([
      [403, 'No tienes permiso para realizar esta acción'],
      [400, 'El tamaño de página debe ser un número entero entre 1 y 50'],
    ])('propaga el error %s de la api', async function (estado, mensaje) {
      fetchSimulado.mockResolvedValueOnce(
        crearRespuesta({ statusCode: estado, message: [mensaje] }, estado),
      );

      const error = await listarFacturasPorCobrar().catch(function (fallo: unknown) {
        return fallo;
      });

      expect(error).toBeInstanceOf(ErrorApi);
      expect(error).toMatchObject({ estado, mensajes: [mensaje] });
    });
  });

  describe('registrarPago', function () {
    it('envía un POST con el cuerpo exacto y devuelve la respuesta', async function () {
      fetchSimulado.mockResolvedValueOnce(crearRespuesta(RESPUESTA_PAGO, 201));
      const solicitud = { monto: 25000.5, medio: 'efectivo' as const, claveIdempotencia: CLAVE };

      const resultado = await registrarPago(31, solicitud);

      expect(llamada().url).toBe('/api/finanzas/facturas/31/pagos');
      expect(llamada().opciones.method).toBe('POST');
      expect(llamada().opciones.body).toBe(
        `{"monto":25000.5,"medio":"efectivo","claveIdempotencia":"${CLAVE}"}`,
      );
      expect(new Headers(llamada().opciones.headers).get('Content-Type')).toBe('application/json');
      expect(resultado).toEqual(RESPUESTA_PAGO);
      expect(solicitud).toEqual({ monto: 25000.5, medio: 'efectivo', claveIdempotencia: CLAVE });
    });

    it('un reintento con la misma solicitud reenvía la misma clave y acepta el 200', async function () {
      fetchSimulado
        .mockResolvedValueOnce(new Response(null, { status: 503 }))
        .mockResolvedValueOnce(crearRespuesta(RESPUESTA_PAGO, 200));
      const solicitud = {
        monto: 1000,
        medio: 'transferencia' as const,
        claveIdempotencia: CLAVE,
      };

      await expect(registrarPago(31, solicitud)).rejects.toMatchObject({
        estado: 503,
        mensajes: [MENSAJE_SIN_CONEXION],
      });
      const resultado = await registrarPago(31, solicitud);

      expect(resultado).toEqual(RESPUESTA_PAGO);
      expect(fetchSimulado).toHaveBeenCalledTimes(2);
      expect(llamada(1).opciones.body).toBe(llamada(0).opciones.body);
      expect(JSON.parse(llamada(1).opciones.body as string)).toEqual(solicitud);
    });

    it.each([
      [409, 'El pago supera lo que falta por cobrar de la factura ($ 500)'],
      [409, 'La clave de idempotencia ya se usó en otro pago con datos distintos'],
      [404, 'La factura no existe o no está entre tus cobros'],
      [400, 'El monto debe ser un número con máximo 2 decimales'],
      [403, 'No tienes permiso para realizar esta acción'],
    ])('propaga el error %s "%s" con sus datos', async function (estado, mensaje) {
      const cuerpo = { statusCode: estado, message: estado === 400 ? [mensaje] : mensaje };
      fetchSimulado.mockResolvedValueOnce(crearRespuesta(cuerpo, estado));

      const error = await registrarPago(31, {
        monto: 1000,
        medio: 'efectivo',
        claveIdempotencia: CLAVE,
      }).catch(function (fallo: unknown) {
        return fallo;
      });

      expect(error).toBeInstanceOf(ErrorApi);
      expect(error).toMatchObject({ estado, mensajes: [mensaje], datos: cuerpo });
    });

    it('sin conexión propaga el fallo de red, que se muestra con el mensaje de conexión', async function () {
      const fallo = new TypeError('Failed to fetch');
      fetchSimulado.mockRejectedValueOnce(fallo);

      const error = await registrarPago(31, {
        monto: 1000,
        medio: 'efectivo',
        claveIdempotencia: CLAVE,
      }).catch(function (rechazo: unknown) {
        return rechazo;
      });

      expect(error).toBe(fallo);
      expect(mensajesDeError(error)).toEqual([MENSAJE_SIN_CONEXION]);
    });
  });

  describe('claves de consulta', function () {
    it('usan el prefijo propio de finanzas', function () {
      expect(clavesFinanzas.todas).toEqual(['finanzas']);
      expect(clavesFinanzas.facturasPorCobrar).toEqual(['finanzas', 'cobros', 'facturas']);
      expect(clavesFinanzas.listaFacturasPorCobrar({ pagina: 2 })).toEqual([
        'finanzas',
        'cobros',
        'facturas',
        'lista',
        { pagina: 2 },
      ]);
    });

    it('la lista paginada cuelga del listado y cambia con el filtro', function () {
      const lista = clavesFinanzas.listaFacturasPorCobrar({ pagina: 1, porPagina: 20 });

      expect(lista.slice(0, 3)).toEqual(clavesFinanzas.facturasPorCobrar);
      expect(lista.slice(0, 1)).toEqual(clavesFinanzas.todas);
      expect(lista).not.toEqual(
        clavesFinanzas.listaFacturasPorCobrar({ pagina: 2, porPagina: 20 }),
      );
      expect(clavesFinanzas.todas).not.toEqual(['ventas']);
    });
  });
});
