import type {
  CuadreRegistrado,
  DetalleCuadre,
  EfectivoPendiente,
  PaginaCuadres,
  PaginaFacturasPorCobrar,
  PaginaTransferenciasPendientes,
  PagosEnRevision,
  RepartidorConCuadres,
  RespuestaConfirmarTransferencia,
  RespuestaRegistrarPago,
} from '@almacenity/tipos';
import { ErrorApi, MENSAJE_SIN_CONEXION, mensajesDeError } from './cliente';
import {
  clavesFinanzas,
  confirmarTransferencia,
  listarCuadres,
  listarEfectivoEnRevision,
  listarFacturasPorCobrar,
  listarRepartidoresConCuadres,
  listarTransferenciasEnRevision,
  listarTransferenciasPendientes,
  obtenerCuadre,
  obtenerEfectivoPendiente,
  registrarCuadre,
  registrarPago,
} from './finanzas';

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

  describe('listarTransferenciasPendientes', function () {
    const TRANSFERENCIAS: PaginaTransferenciasPendientes = {
      transferencias: [
        {
          id: 90,
          monto: 30000.5,
          fecha: '2026-11-15T14:20:00.000Z',
          recibidoPor: { id: 3, nombre: 'Distribuidor de prueba' },
          factura: { numero: 31, saldo: 70000 },
          pedido: { numero: 57 },
          cliente: { nombre: 'Tienda La Esquina' },
        },
      ],
      total: 1,
      pagina: 1,
      porPagina: 20,
      totalPaginas: 1,
    };

    it('consulta la ruta con GET sin cuerpo y devuelve la página', async function () {
      fetchSimulado.mockResolvedValueOnce(crearRespuesta(TRANSFERENCIAS));

      const resultado = await listarTransferenciasPendientes();

      expect(fetchSimulado).toHaveBeenCalledTimes(1);
      expect(llamada().url).toBe('/api/finanzas/cobros/transferencias-pendientes');
      expect(llamada().opciones.method).toBe('GET');
      expect(llamada().opciones.body).toBeUndefined();
      expect(resultado).toEqual(TRANSFERENCIAS);
    });

    it.each([
      ['sin filtro', {}, ''],
      ['solo pagina', { pagina: 2 }, '?pagina=2'],
      ['solo porPagina', { porPagina: 50 }, '?porPagina=50'],
      ['ambos', { pagina: 3, porPagina: 10 }, '?pagina=3&porPagina=10'],
      ['ceros, que la api valida', { pagina: 0, porPagina: 0 }, '?pagina=0&porPagina=0'],
      ['valores indefinidos', { pagina: undefined, porPagina: undefined }, ''],
    ])('envía solo los parámetros definidos: %s', async function (_caso, filtro, consulta) {
      await listarTransferenciasPendientes(filtro);

      expect(llamada().url).toBe(`/api/finanzas/cobros/transferencias-pendientes${consulta}`);
    });

    it.each([
      [403, 'No tienes permiso para realizar esta acción'],
      [400, 'El tamaño de página debe ser un número entero entre 1 y 50'],
      [500, 'Error del servidor'],
    ])('propaga el error %s de la api con sus datos', async function (estado, mensaje) {
      const cuerpo = { statusCode: estado, message: [mensaje] };
      fetchSimulado.mockResolvedValueOnce(crearRespuesta(cuerpo, estado));

      const error = await listarTransferenciasPendientes().catch(function (fallo: unknown) {
        return fallo;
      });

      expect(error).toBeInstanceOf(ErrorApi);
      expect(error).toMatchObject({ estado, mensajes: [mensaje], datos: cuerpo });
    });

    it('sin conexión propaga el fallo de red', async function () {
      const fallo = new TypeError('Failed to fetch');
      fetchSimulado.mockRejectedValueOnce(fallo);

      const error = await listarTransferenciasPendientes().catch(function (rechazo: unknown) {
        return rechazo;
      });

      expect(error).toBe(fallo);
      expect(mensajesDeError(error)).toEqual([MENSAJE_SIN_CONEXION]);
    });
  });

  describe('confirmarTransferencia', function () {
    const CONFIRMACION: RespuestaConfirmarTransferencia = {
      pago: { id: 90, monto: 30000.25, confirmado: true },
      factura: { numero: 31, saldo: 50000.5, estado: 'pendiente' },
    };

    it('envía un POST sin cuerpo a la ruta del pago y devuelve la confirmación', async function () {
      fetchSimulado.mockResolvedValueOnce(crearRespuesta(CONFIRMACION));

      const resultado = await confirmarTransferencia(90);

      expect(fetchSimulado).toHaveBeenCalledTimes(1);
      expect(llamada().url).toBe('/api/finanzas/pagos/90/confirmar');
      expect(llamada().opciones.method).toBe('POST');
      expect(llamada().opciones.body).toBeUndefined();
      expect(new Headers(llamada().opciones.headers).has('Content-Type')).toBe(false);
      expect(resultado).toEqual(CONFIRMACION);
    });

    it('un reintento repite exactamente la misma petición, sin claves de idempotencia', async function () {
      fetchSimulado
        .mockResolvedValueOnce(crearRespuesta(CONFIRMACION))
        .mockResolvedValueOnce(crearRespuesta(CONFIRMACION));

      await confirmarTransferencia(90);
      await confirmarTransferencia(90);

      expect(llamada(1).url).toBe(llamada(0).url);
      expect(llamada(1).opciones.body).toBeUndefined();
      expect(llamada(1).url).not.toContain('?');
    });

    it.each([
      [409, 'Solo se confirman transferencias; el efectivo se confirma al registrar el cuadre'],
      [409, 'La factura de esta transferencia está anulada'],
      [404, 'El pago no existe'],
      [403, 'No tienes permiso para realizar esta acción'],
      [400, 'El id debe ser un número entero'],
    ])('propaga el error %s "%s" con sus datos', async function (estado, mensaje) {
      const cuerpo = { statusCode: estado, message: estado === 400 ? [mensaje] : mensaje };
      fetchSimulado.mockResolvedValueOnce(crearRespuesta(cuerpo, estado));

      const error = await confirmarTransferencia(90).catch(function (fallo: unknown) {
        return fallo;
      });

      expect(error).toBeInstanceOf(ErrorApi);
      expect(error).toMatchObject({ estado, mensajes: [mensaje], datos: cuerpo });
    });

    it('sin conexión propaga el fallo de red', async function () {
      const fallo = new TypeError('Failed to fetch');
      fetchSimulado.mockRejectedValueOnce(fallo);

      const error = await confirmarTransferencia(90).catch(function (rechazo: unknown) {
        return rechazo;
      });

      expect(error).toBe(fallo);
      expect(mensajesDeError(error)).toEqual([MENSAJE_SIN_CONEXION]);
    });
  });

  describe('obtenerEfectivoPendiente', function () {
    const EFECTIVO: EfectivoPendiente = {
      repartidores: [
        {
          repartidor: { id: 4, nombre: 'Carlos Repartidor' },
          montoEsperado: 15000.3,
          cantidadPagos: 2,
          pagos: [
            {
              id: 70,
              monto: 15000.1,
              fecha: '2026-11-15T14:20:00.000Z',
              factura: { numero: 31 },
              pedido: { numero: 57 },
              cliente: { nombre: 'Tienda La Esquina' },
            },
            {
              id: 71,
              monto: 0.2,
              fecha: '2026-11-16T09:00:00.000Z',
              factura: { numero: 32 },
              pedido: { numero: 58 },
              cliente: { nombre: 'Miscelánea Don Pepe' },
            },
          ],
        },
      ],
    };

    it('consulta la ruta con GET sin cuerpo ni parámetros y devuelve la respuesta', async function () {
      fetchSimulado.mockResolvedValueOnce(crearRespuesta(EFECTIVO));

      const resultado = await obtenerEfectivoPendiente();

      expect(fetchSimulado).toHaveBeenCalledTimes(1);
      expect(llamada().url).toBe('/api/finanzas/cuadres/efectivo-pendiente');
      expect(llamada().opciones.method).toBe('GET');
      expect(llamada().opciones.body).toBeUndefined();
      expect(resultado).toEqual(EFECTIVO);
    });

    it.each([
      [403, 'No tienes permiso para realizar esta acción'],
      [500, 'Error del servidor'],
    ])('propaga el error %s de la api con sus datos', async function (estado, mensaje) {
      const cuerpo = { statusCode: estado, message: mensaje };
      fetchSimulado.mockResolvedValueOnce(crearRespuesta(cuerpo, estado));

      const error = await obtenerEfectivoPendiente().catch(function (fallo: unknown) {
        return fallo;
      });

      expect(error).toBeInstanceOf(ErrorApi);
      expect(error).toMatchObject({ estado, mensajes: [mensaje], datos: cuerpo });
    });
  });

  describe('registrarCuadre', function () {
    const CUADRE: CuadreRegistrado = {
      id: 12,
      fecha: '2026-11-18T18:00:00.000Z',
      repartidor: { id: 4, nombre: 'Carlos Repartidor' },
      montoEsperado: 15000.3,
      montoEntregado: 14999.8,
      diferencia: -0.5,
      cantidadPagos: 2,
      facturas: [
        { numero: 31, saldo: 0, estado: 'pagada' },
        { numero: 32, saldo: 999.8, estado: 'pendiente' },
      ],
    };

    it('envía un POST con el cuerpo exacto y devuelve el cuadre', async function () {
      fetchSimulado.mockResolvedValueOnce(crearRespuesta(CUADRE, 201));
      const solicitud = { repartidorId: 4, montoEntregado: 14999.8 };

      const resultado = await registrarCuadre(solicitud);

      expect(llamada().url).toBe('/api/finanzas/cuadres');
      expect(llamada().opciones.method).toBe('POST');
      expect(llamada().opciones.body).toBe('{"repartidorId":4,"montoEntregado":14999.8}');
      expect(new Headers(llamada().opciones.headers).get('Content-Type')).toBe('application/json');
      expect(resultado).toEqual(CUADRE);
      expect(solicitud).toEqual({ repartidorId: 4, montoEntregado: 14999.8 });
    });

    it('envía un monto entregado en cero tal cual', async function () {
      fetchSimulado.mockResolvedValueOnce(crearRespuesta(CUADRE, 201));

      await registrarCuadre({ repartidorId: 4, montoEntregado: 0 });

      expect(llamada().opciones.body).toBe('{"repartidorId":4,"montoEntregado":0}');
    });

    it('no agrega claves de idempotencia: repetir envía exactamente lo mismo', async function () {
      fetchSimulado
        .mockResolvedValueOnce(crearRespuesta(CUADRE, 201))
        .mockResolvedValueOnce(
          crearRespuesta(
            { statusCode: 409, message: 'Esta persona no tiene efectivo pendiente de cuadre' },
            409,
          ),
        );
      const solicitud = { repartidorId: 4, montoEntregado: 14999.8 };

      await registrarCuadre(solicitud);
      const error = await registrarCuadre(solicitud).catch(function (fallo: unknown) {
        return fallo;
      });

      expect(llamada(1).opciones.body).toBe(llamada(0).opciones.body);
      expect(JSON.parse(llamada(1).opciones.body as string)).toEqual(solicitud);
      expect(error).toMatchObject({
        estado: 409,
        mensajes: ['Esta persona no tiene efectivo pendiente de cuadre'],
      });
    });

    it.each([
      [409, 'Esta persona no tiene efectivo pendiente de cuadre'],
      [409, 'La factura #31 está anulada y tiene efectivo pendiente; revísala antes de cuadrar'],
      [400, 'El monto entregado debe ser un número con máximo 2 decimales'],
      [403, 'No tienes permiso para realizar esta acción'],
    ])('propaga el error %s "%s" con sus datos', async function (estado, mensaje) {
      const cuerpo = { statusCode: estado, message: estado === 400 ? [mensaje] : mensaje };
      fetchSimulado.mockResolvedValueOnce(crearRespuesta(cuerpo, estado));

      const error = await registrarCuadre({ repartidorId: 4, montoEntregado: 1000 }).catch(
        function (fallo: unknown) {
          return fallo;
        },
      );

      expect(error).toBeInstanceOf(ErrorApi);
      expect(error).toMatchObject({ estado, mensajes: [mensaje], datos: cuerpo });
    });

    it('sin conexión propaga el fallo de red', async function () {
      const fallo = new TypeError('Failed to fetch');
      fetchSimulado.mockRejectedValueOnce(fallo);

      const error = await registrarCuadre({ repartidorId: 4, montoEntregado: 1000 }).catch(
        function (rechazo: unknown) {
          return rechazo;
        },
      );

      expect(error).toBe(fallo);
      expect(mensajesDeError(error)).toEqual([MENSAJE_SIN_CONEXION]);
    });
  });

  describe('listarCuadres', function () {
    const RUTA = '/api/finanzas/cuadres';
    const CUADRES: PaginaCuadres = {
      cuadres: [
        {
          id: 12,
          fecha: '2026-11-18T18:00:00.000Z',
          repartidor: { id: 4, nombre: 'Carlos Repartidor' },
          recibidoPor: { id: 2, nombre: 'Encargada' },
          montoEsperado: 15000.3,
          montoEntregado: 14999.8,
          diferencia: -0.5,
          cantidadPagos: 2,
        },
      ],
      total: 1,
      pagina: 1,
      porPagina: 20,
      totalPaginas: 1,
    };

    it('sin filtro consulta la ruta con GET, sin parámetros ni cuerpo, y devuelve la página', async function () {
      fetchSimulado.mockResolvedValueOnce(crearRespuesta(CUADRES));

      const resultado = await listarCuadres();

      expect(fetchSimulado).toHaveBeenCalledTimes(1);
      expect(llamada().url).toBe(RUTA);
      expect(llamada().opciones.method).toBe('GET');
      expect(llamada().opciones.body).toBeUndefined();
      expect(resultado).toEqual(CUADRES);
    });

    it('un filtro vacío tampoco agrega parámetros', async function () {
      await listarCuadres({});

      expect(llamada().url).toBe(RUTA);
    });

    it('envía los cinco parámetros juntos', async function () {
      await listarCuadres({
        repartidorId: 4,
        desde: '2026-11-01',
        hasta: '2026-11-30',
        pagina: 2,
        porPagina: 10,
      });

      const url = new URL(llamada().url as string, 'http://localhost');
      expect(url.pathname).toBe(RUTA);
      expect(Object.fromEntries(url.searchParams)).toEqual({
        repartidorId: '4',
        desde: '2026-11-01',
        hasta: '2026-11-30',
        pagina: '2',
        porPagina: '10',
      });
    });

    it.each([
      ['repartidorId', { repartidorId: 4 }, '?repartidorId=4'],
      ['desde', { desde: '2026-11-01' }, '?desde=2026-11-01'],
      ['hasta', { hasta: '2026-11-30' }, '?hasta=2026-11-30'],
      ['pagina', { pagina: 3 }, '?pagina=3'],
      ['porPagina', { porPagina: 50 }, '?porPagina=50'],
    ])('envía solo %s cuando es el único definido', async function (_nombre, filtro, consulta) {
      await listarCuadres(filtro);

      expect(llamada().url).toBe(`${RUTA}${consulta}`);
    });

    it('envía ceros para que la api los valide', async function () {
      await listarCuadres({ repartidorId: 0, pagina: 0, porPagina: 0 });

      expect(llamada().url).toBe(`${RUTA}?repartidorId=0&pagina=0&porPagina=0`);
    });

    it('omite los valores indefinidos', async function () {
      await listarCuadres({
        repartidorId: undefined,
        desde: undefined,
        hasta: '2026-11-30',
        pagina: undefined,
        porPagina: undefined,
      });

      expect(llamada().url).toBe(`${RUTA}?hasta=2026-11-30`);
    });

    it.each([
      [403, 'No tienes permiso para realizar esta acción'],
      [400, 'La fecha desde no puede ser posterior a la fecha hasta'],
      [500, 'Error del servidor'],
    ])('propaga el error %s de la api con sus datos', async function (estado, mensaje) {
      const cuerpo = { statusCode: estado, message: mensaje };
      fetchSimulado.mockResolvedValueOnce(crearRespuesta(cuerpo, estado));

      const error = await listarCuadres({ desde: '2026-11-30', hasta: '2026-11-01' }).catch(
        function (fallo: unknown) {
          return fallo;
        },
      );

      expect(error).toBeInstanceOf(ErrorApi);
      expect(error).toMatchObject({ estado, mensajes: [mensaje], datos: cuerpo });
    });

    it('sin conexión propaga el fallo de red', async function () {
      const fallo = new TypeError('Failed to fetch');
      fetchSimulado.mockRejectedValueOnce(fallo);

      const error = await listarCuadres().catch(function (rechazo: unknown) {
        return rechazo;
      });

      expect(error).toBe(fallo);
      expect(mensajesDeError(error)).toEqual([MENSAJE_SIN_CONEXION]);
    });
  });

  describe('obtenerCuadre', function () {
    const DETALLE: DetalleCuadre = {
      id: 12,
      fecha: '2026-11-18T19:00:00.000Z',
      repartidor: { id: 4, nombre: 'Carlos Repartidor' },
      recibidoPor: { id: 2, nombre: 'Laura Encargada' },
      montoEsperado: 999.99,
      montoEntregado: 1000.5,
      diferencia: 0.51,
      cantidadPagos: 1,
      pagos: [
        {
          id: 70,
          monto: 999.99,
          fecha: '2026-11-17T10:00:00.000Z',
          factura: { numero: 31 },
          pedido: { numero: 57 },
          cliente: { id: 9, nombre: 'Tienda La Esquina' },
          recibidoPor: { id: 4, nombre: 'Carlos Repartidor' },
          excepcion: null,
        },
      ],
    };

    it('consulta la ruta del cuadre con GET, sin cuerpo ni parámetros, y devuelve el detalle', async function () {
      fetchSimulado.mockResolvedValueOnce(crearRespuesta(DETALLE));

      const resultado = await obtenerCuadre(12);

      expect(fetchSimulado).toHaveBeenCalledTimes(1);
      expect(llamada().url).toBe('/api/finanzas/cuadres/12');
      expect(llamada().opciones.method).toBe('GET');
      expect(llamada().opciones.body).toBeUndefined();
      expect(resultado).toEqual(DETALLE);
    });

    it.each([
      [404, 'El cuadre no existe'],
      [400, 'El id debe ser un número entero'],
      [403, 'No tienes permiso para realizar esta acción'],
      [500, 'Error del servidor'],
    ])('propaga el error %s de la api con sus datos', async function (estado, mensaje) {
      const cuerpo = { statusCode: estado, message: estado === 400 ? [mensaje] : mensaje };
      fetchSimulado.mockResolvedValueOnce(crearRespuesta(cuerpo, estado));

      const error = await obtenerCuadre(12).catch(function (fallo: unknown) {
        return fallo;
      });

      expect(error).toBeInstanceOf(ErrorApi);
      expect(error).toMatchObject({ estado, mensajes: [mensaje], datos: cuerpo });
    });

    it('sin conexión propaga el fallo de red', async function () {
      const fallo = new TypeError('Failed to fetch');
      fetchSimulado.mockRejectedValueOnce(fallo);

      const error = await obtenerCuadre(12).catch(function (rechazo: unknown) {
        return rechazo;
      });

      expect(error).toBe(fallo);
      expect(mensajesDeError(error)).toEqual([MENSAJE_SIN_CONEXION]);
    });
  });

  describe('listarRepartidoresConCuadres', function () {
    const REPARTIDORES: RepartidorConCuadres[] = [
      { id: 7, nombre: 'Álvaro Mensajero' },
      { id: 4, nombre: 'Carlos Repartidor' },
    ];

    it('consulta la ruta con GET, sin cuerpo ni parámetros, y devuelve la lista', async function () {
      fetchSimulado.mockResolvedValueOnce(crearRespuesta(REPARTIDORES));

      const resultado = await listarRepartidoresConCuadres();

      expect(fetchSimulado).toHaveBeenCalledTimes(1);
      expect(llamada().url).toBe('/api/finanzas/cuadres/repartidores');
      expect(llamada().opciones.method).toBe('GET');
      expect(llamada().opciones.body).toBeUndefined();
      expect(resultado).toEqual(REPARTIDORES);
    });

    it('devuelve una lista vacía tal cual', async function () {
      fetchSimulado.mockResolvedValueOnce(crearRespuesta([]));

      expect(await listarRepartidoresConCuadres()).toEqual([]);
    });

    it.each([
      [403, 'No tienes permiso para realizar esta acción'],
      [500, 'Error del servidor'],
    ])('propaga el error %s de la api con sus datos', async function (estado, mensaje) {
      const cuerpo = { statusCode: estado, message: mensaje };
      fetchSimulado.mockResolvedValueOnce(crearRespuesta(cuerpo, estado));

      const error = await listarRepartidoresConCuadres().catch(function (fallo: unknown) {
        return fallo;
      });

      expect(error).toBeInstanceOf(ErrorApi);
      expect(error).toMatchObject({ estado, mensajes: [mensaje], datos: cuerpo });
    });

    it('sin conexión propaga el fallo de red', async function () {
      const fallo = new TypeError('Failed to fetch');
      fetchSimulado.mockRejectedValueOnce(fallo);

      const error = await listarRepartidoresConCuadres().catch(function (rechazo: unknown) {
        return rechazo;
      });

      expect(error).toBe(fallo);
      expect(mensajesDeError(error)).toEqual([MENSAJE_SIN_CONEXION]);
    });
  });

  describe('pagos en revisión', function () {
    const EN_REVISION: PagosEnRevision = {
      pagos: [
        {
          id: 70,
          monto: 5000,
          fecha: '2026-11-16T15:00:00.000Z',
          factura: { numero: 31 },
          pedido: { numero: 57 },
          cliente: { nombre: 'Tienda La Esquina' },
          recibidoPor: { id: 4, nombre: 'Carlos Repartidor' },
          motivo: 'Factura anulada; requiere revisión manual',
        },
      ],
    };

    it.each([
      [
        'listarTransferenciasEnRevision',
        listarTransferenciasEnRevision,
        '/api/finanzas/cobros/transferencias-en-revision',
      ],
      [
        'listarEfectivoEnRevision',
        listarEfectivoEnRevision,
        '/api/finanzas/cuadres/efectivo-en-revision',
      ],
    ] as const)(
      '%s consulta su ruta con GET y devuelve la respuesta',
      async function (_nombre, listar, ruta) {
        fetchSimulado.mockResolvedValueOnce(crearRespuesta(EN_REVISION));

        const resultado = await listar();

        expect(fetchSimulado).toHaveBeenCalledTimes(1);
        expect(llamada().url).toBe(ruta);
        expect(llamada().opciones.method).toBe('GET');
        expect(llamada().opciones.body).toBeUndefined();
        expect(resultado).toEqual(EN_REVISION);
      },
    );

    it.each([
      ['listarTransferenciasEnRevision', listarTransferenciasEnRevision],
      ['listarEfectivoEnRevision', listarEfectivoEnRevision],
    ] as const)('%s propaga los errores de la api', async function (_nombre, listar) {
      const cuerpo = { statusCode: 403, message: 'No tienes permiso para realizar esta acción' };
      fetchSimulado.mockResolvedValueOnce(crearRespuesta(cuerpo, 403));

      const error = await listar().catch(function (fallo: unknown) {
        return fallo;
      });

      expect(error).toBeInstanceOf(ErrorApi);
      expect(error).toMatchObject({ estado: 403, datos: cuerpo });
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

    it('las transferencias pendientes tienen claves propias bajo finanzas', function () {
      const lista = clavesFinanzas.listaTransferenciasPendientes({ pagina: 2, porPagina: 10 });

      expect(clavesFinanzas.transferenciasPendientes).toEqual([
        'finanzas',
        'cobros',
        'transferencias-pendientes',
      ]);
      expect(lista).toEqual([
        'finanzas',
        'cobros',
        'transferencias-pendientes',
        'lista',
        { pagina: 2, porPagina: 10 },
      ]);
      expect(lista.slice(0, 3)).toEqual(clavesFinanzas.transferenciasPendientes);
      expect(lista.slice(0, 1)).toEqual(clavesFinanzas.todas);
      expect(lista).not.toEqual(
        clavesFinanzas.listaTransferenciasPendientes({ pagina: 3, porPagina: 10 }),
      );
    });

    it('el efectivo pendiente tiene su propia clave bajo finanzas', function () {
      expect(clavesFinanzas.efectivoPendiente).toEqual([
        'finanzas',
        'cuadres',
        'efectivo-pendiente',
      ]);
      expect(clavesFinanzas.efectivoPendiente.slice(0, 1)).toEqual(clavesFinanzas.todas);
      expect(clavesFinanzas.efectivoPendiente.slice(0, 2)).not.toEqual(
        clavesFinanzas.transferenciasPendientes.slice(0, 2),
      );
    });

    it('el historial de cuadres tiene claves propias bajo finanzas', function () {
      const filtro = { repartidorId: 4, desde: '2026-11-01', pagina: 2 };
      const lista = clavesFinanzas.listaCuadres(filtro);

      expect(clavesFinanzas.cuadres).toEqual(['finanzas', 'cuadres', 'historial']);
      expect(lista).toEqual(['finanzas', 'cuadres', 'historial', 'lista', filtro]);
      expect(lista.slice(0, 3)).toEqual(clavesFinanzas.cuadres);
      expect(lista.slice(0, 1)).toEqual(clavesFinanzas.todas);
      expect(lista).not.toEqual(clavesFinanzas.listaCuadres({ ...filtro, pagina: 3 }));
      expect(clavesFinanzas.efectivoPendiente.slice(0, 3)).not.toEqual(clavesFinanzas.cuadres);
    });

    it('el detalle de un cuadre tiene una clave propia bajo finanzas y cuadres', function () {
      const clave = clavesFinanzas.cuadre(12);

      expect(clave).toEqual(['finanzas', 'cuadres', 'detalle', 12]);
      expect(clave.slice(0, 2)).toEqual(clavesFinanzas.efectivoPendiente.slice(0, 2));
      expect(clave.slice(0, 3)).not.toEqual(clavesFinanzas.cuadres);
      expect(clave.slice(0, 3)).not.toEqual(clavesFinanzas.efectivoPendiente);
      expect(clavesFinanzas.listaCuadres({}).slice(0, 3)).not.toEqual(clave.slice(0, 3));
      expect(clave).not.toEqual(clavesFinanzas.cuadre(13));
    });

    it('los repartidores con cuadres tienen una clave propia bajo finanzas y cuadres', function () {
      const clave = clavesFinanzas.repartidoresConCuadres;

      expect(clave).toEqual(['finanzas', 'cuadres', 'repartidores']);
      for (const otra of [
        clavesFinanzas.cuadres,
        clavesFinanzas.listaCuadres({}),
        clavesFinanzas.cuadre(1),
        clavesFinanzas.efectivoPendiente,
      ]) {
        expect(otra.slice(0, 2)).toEqual(clave.slice(0, 2));
        expect(otra.slice(0, 3)).not.toEqual(clave);
      }
    });

    it('las bandejas en revisión tienen claves propias, separadas de las normales', function () {
      expect(clavesFinanzas.transferenciasEnRevision).toEqual([
        'finanzas',
        'cobros',
        'transferencias-en-revision',
      ]);
      expect(clavesFinanzas.efectivoEnRevision).toEqual([
        'finanzas',
        'cuadres',
        'efectivo-en-revision',
      ]);
      expect(clavesFinanzas.transferenciasEnRevision).not.toEqual(
        clavesFinanzas.transferenciasPendientes,
      );
      expect(clavesFinanzas.efectivoEnRevision).not.toEqual(clavesFinanzas.efectivoPendiente);
    });

    it('no comparten prefijo con las facturas por cobrar', function () {
      const transferencias = clavesFinanzas.listaTransferenciasPendientes({});
      const facturas = clavesFinanzas.listaFacturasPorCobrar({});

      expect(transferencias.slice(0, 3)).not.toEqual(clavesFinanzas.facturasPorCobrar);
      expect(facturas.slice(0, 3)).not.toEqual(clavesFinanzas.transferenciasPendientes);
    });
  });
});
