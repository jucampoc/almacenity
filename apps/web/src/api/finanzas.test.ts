import type {
  CobroFactura,
  CuadreRegistrado,
  DetalleCuadre,
  DetalleExcepcionPago,
  EfectivoPendiente,
  PaginaCuadres,
  PaginaExcepcionesPago,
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
  ejecutarAccionExcepcionPago,
  listarCuadres,
  listarEfectivoEnRevision,
  listarExcepcionesPago,
  listarFacturasCompletadas,
  listarFacturasPorCobrar,
  listarHistorialCobros,
  listarRepartidoresConCuadres,
  listarTransferenciasEnRevision,
  listarTransferenciasPendientes,
  obtenerCobroFactura,
  obtenerCuadre,
  obtenerEfectivoPendiente,
  obtenerExcepcionPago,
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
  facturas: [{ ...FACTURA, totalAbonado: 20000, puedeRegistrarCobro: true }],
  total: 1,
  pagina: 1,
  porPagina: 20,
  totalPaginas: 1,
  resumen: { totalPorCobrar: 80000, antiguedadPromedioDias: 8.5 },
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

const COBRO: CobroFactura = {
  ...FACTURA,
  totalAbonado: 19999.5,
  pagos: [
    {
      id: 5,
      monto: 12000.25,
      medio: 'transferencia',
      fecha: '2026-11-11T14:00:00.000Z',
      estado: 'confirmado',
      recibidoPor: { id: 1, nombre: 'Dueño' },
      nota: 'Consignó desde Bancolombia',
    },
    {
      id: 6,
      monto: 7999.25,
      medio: 'efectivo',
      fecha: '2026-11-12T14:00:00.000Z',
      estado: 'cuadrado',
      recibidoPor: { id: 7, nombre: 'Repartidor Uno' },
      nota: null,
    },
    {
      id: 8,
      monto: 25000.5,
      medio: 'efectivo',
      fecha: '2026-11-12T14:00:00.000Z',
      estado: 'pendiente',
      recibidoPor: { id: 7, nombre: 'Repartidor Uno' },
      nota: null,
    },
  ],
};

const CLAVE = '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b';

const DETALLE_EXCEPCION: DetalleExcepcionPago = {
  id: 7,
  version: 2,
  estado: 'abierta',
  custodia: 'banco',
  resultado: null,
  custodio: null,
  abiertaEn: '2026-11-18T10:00:00.000Z',
  abiertaPor: { id: 2, nombre: 'Laura' },
  cargaInicial: false,
  cerradaEn: null,
  cerradaPor: null,
  pago: {
    id: 70,
    monto: 12345.67,
    medio: 'transferencia',
    fecha: '2026-11-17T15:00:00.000Z',
    recibidoPor: { id: 2, nombre: 'Laura' },
    estado: 'pendiente',
  },
  factura: { numero: 31 },
  pedido: { numero: 57 },
  cliente: { nombre: 'Tienda La Esquina' },
  accionesDisponibles: ['devolver_al_cliente'],
  eventos: [
    {
      id: 1,
      tipo: 'abierta',
      registradoPor: { id: 2, nombre: 'Laura' },
      entregadoPor: null,
      recibidoPor: null,
      custodiaResultante: 'sin_verificar',
      custodioResultante: null,
      nota: null,
      referencia: null,
      fechaHecho: '2026-11-18T10:00:00.000Z',
      registradoEn: '2026-11-18T10:00:00.000Z',
    },
  ],
  reembolso: null,
};

const PAGINA_EXCEPCIONES: PaginaExcepcionesPago = {
  excepciones: [DETALLE_EXCEPCION],
  total: 1,
  pagina: 1,
  porPagina: 20,
  totalPaginas: 1,
};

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
      [
        'búsqueda por nombre',
        { busqueda: 'Tienda La' },
        '/api/finanzas/cobros/facturas?busqueda=Tienda+La',
      ],
      [
        'búsqueda por teléfono con símbolos codificados',
        { busqueda: '+57 (300) 000-0101' },
        '/api/finanzas/cobros/facturas?busqueda=%2B57+%28300%29+000-0101',
      ],
      [
        'búsqueda recortada junto a la paginación',
        { pagina: 2, porPagina: 10, busqueda: '  esquina  ' },
        '/api/finanzas/cobros/facturas?pagina=2&porPagina=10&busqueda=esquina',
      ],
      ['búsqueda vacía', { busqueda: '' }, '/api/finanzas/cobros/facturas'],
      ['búsqueda solo con espacios', { busqueda: '   ' }, '/api/finanzas/cobros/facturas'],
      ['búsqueda indefinida', { busqueda: undefined }, '/api/finanzas/cobros/facturas'],
    ])('envía solo los parámetros con valor: %s', async function (_caso, filtro, url) {
      await listarFacturasPorCobrar(filtro);

      expect(llamada().url).toBe(url);
    });

    it('con búsqueda devuelve intacta la página filtrada y su resumen', async function () {
      const filtrada = {
        ...PAGINA,
        total: 37,
        totalPaginas: 2,
        resumen: { totalPorCobrar: 1234.56, antiguedadPromedioDias: 4.7 },
      };
      fetchSimulado.mockResolvedValueOnce(crearRespuesta(filtrada));

      const resultado = await listarFacturasPorCobrar({ busqueda: 'esquina' });

      expect(resultado).toEqual(filtrada);
    });

    it.each([
      [403, 'No tienes permiso para realizar esta acción'],
      [400, 'El tamaño de página debe ser un número entero entre 1 y 50'],
      [400, 'La búsqueda no puede tener más de 100 caracteres'],
      [400, 'La búsqueda debe ser un texto'],
    ])('propaga el error %s de la api: %s', async function (estado, mensaje) {
      fetchSimulado.mockResolvedValueOnce(
        crearRespuesta({ statusCode: estado, message: [mensaje] }, estado),
      );

      const error = await listarFacturasPorCobrar({ busqueda: 'x' }).catch(function (
        fallo: unknown,
      ) {
        return fallo;
      });

      expect(error).toBeInstanceOf(ErrorApi);
      expect(error).toMatchObject({ estado, mensajes: [mensaje] });
    });
  });

  describe('listarFacturasCompletadas', function () {
    const COMPLETADAS = {
      facturas: [
        {
          numero: 12,
          fecha: '2026-11-01T15:00:00.000Z',
          total: 1000,
          totalAbonado: 1000,
          cliente: { id: 4, nombre: 'Tienda La Esquina' },
          pedido: { numero: 30 },
        },
      ],
      total: 1,
      pagina: 1,
      porPagina: 20,
      totalPaginas: 1,
      resumen: { totalAbonado: 1000 },
    };

    it('consulta su ruta con GET y devuelve la página intacta', async function () {
      fetchSimulado.mockResolvedValueOnce(crearRespuesta(COMPLETADAS));

      const resultado = await listarFacturasCompletadas();

      expect(llamada().url).toBe('/api/finanzas/cobros/facturas-completadas');
      expect(llamada().opciones.method).toBe('GET');
      expect(resultado).toEqual(COMPLETADAS);
    });

    it.each([
      [
        'paginación y búsqueda recortada',
        { pagina: 2, porPagina: 10, busqueda: '  esquina ' },
        '/api/finanzas/cobros/facturas-completadas?pagina=2&porPagina=10&busqueda=esquina',
      ],
      ['búsqueda vacía', { busqueda: '   ' }, '/api/finanzas/cobros/facturas-completadas'],
    ])('envía solo los parámetros con valor: %s', async function (_caso, filtro, url) {
      fetchSimulado.mockResolvedValueOnce(crearRespuesta(COMPLETADAS));

      await listarFacturasCompletadas(filtro);

      expect(llamada().url).toBe(url);
    });

    it('propaga los errores de la api', async function () {
      const cuerpo = { statusCode: 403, message: 'No tienes permiso para realizar esta acción' };
      fetchSimulado.mockResolvedValueOnce(crearRespuesta(cuerpo, 403));

      await expect(listarFacturasCompletadas()).rejects.toMatchObject({
        estado: 403,
        mensajes: ['No tienes permiso para realizar esta acción'],
      });
    });

    it('tiene claves propias que separan búsquedas y no comparten caché con las facturas por cobrar', function () {
      expect(clavesFinanzas.listaFacturasCompletadas({ busqueda: ' esquina ' })).toEqual([
        'finanzas',
        'cobros',
        'facturas-completadas',
        'lista',
        { busqueda: 'esquina' },
      ]);
      expect(clavesFinanzas.listaFacturasCompletadas({ busqueda: '  ' })).toEqual(
        clavesFinanzas.listaFacturasCompletadas({}),
      );
      expect(clavesFinanzas.listaFacturasCompletadas({}).slice(0, 3)).toEqual(
        clavesFinanzas.facturasCompletadas,
      );
      expect(clavesFinanzas.listaFacturasCompletadas({}).slice(0, 3)).not.toEqual(
        clavesFinanzas.facturasPorCobrar,
      );
    });
  });

  describe('listarHistorialCobros', function () {
    const HISTORIAL = {
      pagos: [
        {
          id: 90,
          monto: 10000.5,
          medio: 'transferencia' as const,
          fecha: '2026-11-18T16:00:00.000Z',
          nota: 'Consignó desde Bancolombia',
          estado: 'pendiente' as const,
          factura: { numero: 31 },
          pedido: { numero: 57 },
          cliente: { id: 4, nombre: 'Tienda La Esquina' },
          recibidoPor: { id: 7, nombre: 'Repartidor Uno' },
        },
      ],
      total: 1,
      pagina: 1,
      porPagina: 20,
      totalPaginas: 1,
    };

    it('consulta su ruta con GET y devuelve la página intacta', async function () {
      fetchSimulado.mockResolvedValueOnce(crearRespuesta(HISTORIAL));

      const resultado = await listarHistorialCobros();

      expect(llamada().url).toBe('/api/finanzas/cobros/historial');
      expect(llamada().opciones.method).toBe('GET');
      expect(llamada().opciones.body).toBeUndefined();
      expect(resultado).toEqual(HISTORIAL);
    });

    it.each([
      ['sin filtro', {}, '/api/finanzas/cobros/historial'],
      [
        'paginación y búsqueda recortada',
        { pagina: 2, porPagina: 10, busqueda: '  esquina ' },
        '/api/finanzas/cobros/historial?pagina=2&porPagina=10&busqueda=esquina',
      ],
      [
        'búsqueda por teléfono con símbolos codificados',
        { busqueda: '+57 (300) 000-0101' },
        '/api/finanzas/cobros/historial?busqueda=%2B57+%28300%29+000-0101',
      ],
      [
        'valores indefinidos y búsqueda vacía',
        {
          pagina: undefined,
          porPagina: undefined,
          busqueda: '   ',
          medio: undefined,
          estado: undefined,
        },
        '/api/finanzas/cobros/historial',
      ],
      [
        'transferencias pendientes',
        { medio: 'transferencia' as const, estado: 'pendiente' as const },
        '/api/finanzas/cobros/historial?medio=transferencia&estado=pendiente',
      ],
      [
        'estado cuadrado con búsqueda y paginación',
        { pagina: 2, porPagina: 50, busqueda: ' sol ', estado: 'cuadrado' as const },
        '/api/finanzas/cobros/historial?pagina=2&porPagina=50&busqueda=sol&estado=cuadrado',
      ],
    ])('envía solo los parámetros con valor: %s', async function (_caso, filtro, url) {
      fetchSimulado.mockResolvedValueOnce(crearRespuesta(HISTORIAL));

      await listarHistorialCobros(filtro);

      expect(llamada().url).toBe(url);
    });

    it.each([
      [403, 'No tienes permiso para realizar esta acción'],
      [400, 'La búsqueda no puede tener más de 100 caracteres'],
      [400, 'El estado del pago debe ser pendiente, confirmado o cuadrado'],
    ])('propaga el error %s de la api: %s', async function (estado, mensaje) {
      const cuerpo = { statusCode: estado, message: [mensaje] };
      fetchSimulado.mockResolvedValueOnce(crearRespuesta(cuerpo, estado));

      const error = await listarHistorialCobros({ busqueda: 'x' }).catch(function (fallo: unknown) {
        return fallo;
      });

      expect(error).toBeInstanceOf(ErrorApi);
      expect(error).toMatchObject({ estado, mensajes: [mensaje], datos: cuerpo });
    });

    it('tiene claves propias que normalizan la búsqueda y no se comparten con facturas', function () {
      expect(clavesFinanzas.listaHistorialCobros({ pagina: 2, busqueda: ' esquina ' })).toEqual([
        'finanzas',
        'cobros',
        'historial',
        'lista',
        { pagina: 2, busqueda: 'esquina' },
      ]);
      expect(clavesFinanzas.listaHistorialCobros({ busqueda: '  ' })).toEqual(
        clavesFinanzas.listaHistorialCobros({}),
      );
      expect(clavesFinanzas.listaHistorialCobros({}).slice(0, 3)).toEqual(
        clavesFinanzas.historialCobros,
      );
      for (const otra of [clavesFinanzas.facturasPorCobrar, clavesFinanzas.facturasCompletadas]) {
        expect(clavesFinanzas.listaHistorialCobros({}).slice(0, otra.length)).not.toEqual(otra);
      }
      expect(clavesFinanzas.listaHistorialCobros({})).not.toEqual(
        clavesFinanzas.listaFacturasPorCobrar({}),
      );
      expect(clavesFinanzas.listaHistorialCobros({})).not.toEqual(
        clavesFinanzas.listaFacturasCompletadas({}),
      );
    });

    it('incluye medio y estado en la clave sin mezclar listas distintas', function () {
      const pendientes = clavesFinanzas.listaHistorialCobros({
        medio: 'transferencia',
        estado: 'pendiente',
      });

      expect(pendientes).toEqual([
        'finanzas',
        'cobros',
        'historial',
        'lista',
        { medio: 'transferencia', estado: 'pendiente' },
      ]);
      for (const otro of [
        {},
        { medio: 'transferencia' as const },
        { estado: 'pendiente' as const },
        { medio: 'efectivo' as const, estado: 'pendiente' as const },
        { medio: 'transferencia' as const, estado: 'cuadrado' as const },
      ]) {
        expect(clavesFinanzas.listaHistorialCobros(otro)).not.toEqual(pendientes);
      }
      expect(
        clavesFinanzas.listaHistorialCobros({
          medio: 'transferencia',
          estado: 'pendiente',
          busqueda: '  sol ',
        }),
      ).toEqual(
        clavesFinanzas.listaHistorialCobros({
          medio: 'transferencia',
          estado: 'pendiente',
          busqueda: 'sol',
        }),
      );
      expect(pendientes.slice(0, 3)).toEqual(clavesFinanzas.historialCobros);
      expect(pendientes).not.toEqual(clavesFinanzas.listaTransferenciasPendientes({}));
    });
  });

  describe('obtenerCobroFactura', function () {
    it('consulta el cobro y devuelve intactos el total abonado y el historial', async function () {
      fetchSimulado.mockResolvedValueOnce(crearRespuesta(COBRO));

      const resultado = await obtenerCobroFactura(31);

      expect(llamada().url).toBe('/api/finanzas/facturas/31/cobro');
      expect(llamada().opciones.method ?? 'GET').toBe('GET');
      expect(llamada().opciones.body).toBeUndefined();
      expect(resultado).toEqual(COBRO);
      expect(resultado.totalAbonado).toBe(19999.5);
      expect(resultado.pagos).toEqual(COBRO.pagos);
    });

    it.each([
      [404, 'La factura no existe o está anulada'],
      [404, 'La factura no existe o no está entre tus cobros'],
      [403, 'No tienes permiso para realizar esta acción'],
      [400, 'El número de factura debe ser un número entero'],
    ])('propaga el error %s "%s" con sus datos', async function (estado, mensaje) {
      const cuerpo = { statusCode: estado, message: estado === 400 ? [mensaje] : mensaje };
      fetchSimulado.mockResolvedValueOnce(crearRespuesta(cuerpo, estado));

      const error = await obtenerCobroFactura(31).catch(function (fallo: unknown) {
        return fallo;
      });

      expect(error).toBeInstanceOf(ErrorApi);
      expect(error).toMatchObject({ estado, mensajes: [mensaje], datos: cuerpo });
    });

    it('sin conexión propaga el fallo de red, que se muestra con el mensaje de conexión', async function () {
      const fallo = new TypeError('Failed to fetch');
      fetchSimulado.mockRejectedValueOnce(fallo);

      const error = await obtenerCobroFactura(31).catch(function (rechazo: unknown) {
        return rechazo;
      });

      expect(error).toBe(fallo);
      expect(mensajesDeError(error)).toEqual([MENSAJE_SIN_CONEXION]);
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

  describe('excepciones de pagos anulados', function () {
    describe('listarExcepcionesPago', function () {
      it('consulta la ruta con GET y devuelve la página', async function () {
        fetchSimulado.mockResolvedValueOnce(crearRespuesta(PAGINA_EXCEPCIONES));

        const resultado = await listarExcepcionesPago();

        expect(fetchSimulado).toHaveBeenCalledTimes(1);
        expect(llamada().url).toBe('/api/finanzas/excepciones-pago');
        expect(llamada().opciones.method).toBe('GET');
        expect(llamada().opciones.body).toBeUndefined();
        expect(resultado).toEqual(PAGINA_EXCEPCIONES);
      });

      it.each([
        ['sin filtro', {}, '/api/finanzas/excepciones-pago'],
        ['estado', { estado: 'abierta' as const }, '/api/finanzas/excepciones-pago?estado=abierta'],
        ['medio', { medio: 'efectivo' as const }, '/api/finanzas/excepciones-pago?medio=efectivo'],
        [
          'custodia',
          { custodia: 'sin_verificar' as const },
          '/api/finanzas/excepciones-pago?custodia=sin_verificar',
        ],
        [
          'todos, en orden',
          {
            estado: 'cerrada' as const,
            medio: 'transferencia' as const,
            custodia: 'banco' as const,
            pagina: 2,
            porPagina: 10,
          },
          '/api/finanzas/excepciones-pago?estado=cerrada&medio=transferencia&custodia=banco&pagina=2&porPagina=10',
        ],
        [
          'ceros, que la api valida',
          { pagina: 0, porPagina: 0 },
          '/api/finanzas/excepciones-pago?pagina=0&porPagina=0',
        ],
        [
          'valores indefinidos',
          { estado: undefined, medio: undefined, custodia: undefined, pagina: undefined },
          '/api/finanzas/excepciones-pago',
        ],
      ])('envía solo los parámetros con valor: %s', async function (_caso, filtro, url) {
        fetchSimulado.mockResolvedValueOnce(crearRespuesta(PAGINA_EXCEPCIONES));

        await listarExcepcionesPago(filtro);

        expect(llamada().url).toBe(url);
      });

      it.each([
        [403, 'No tienes permiso para realizar esta acción'],
        [400, 'El estado debe ser abierta o cerrada'],
      ])('propaga el error %s de la api', async function (estado, mensaje) {
        const cuerpo = { statusCode: estado, message: [mensaje] };
        fetchSimulado.mockResolvedValueOnce(crearRespuesta(cuerpo, estado));

        const error = await listarExcepcionesPago().catch(function (fallo: unknown) {
          return fallo;
        });

        expect(error).toBeInstanceOf(ErrorApi);
        expect(error).toMatchObject({ estado, mensajes: [mensaje], datos: cuerpo });
      });
    });

    describe('obtenerExcepcionPago', function () {
      it('consulta el detalle por id con GET', async function () {
        fetchSimulado.mockResolvedValueOnce(crearRespuesta(DETALLE_EXCEPCION));

        const resultado = await obtenerExcepcionPago(7);

        expect(llamada().url).toBe('/api/finanzas/excepciones-pago/7');
        expect(llamada().opciones.method).toBe('GET');
        expect(llamada().opciones.body).toBeUndefined();
        expect(resultado).toEqual(DETALLE_EXCEPCION);
      });

      it('propaga el 404 de una excepción inexistente', async function () {
        fetchSimulado.mockResolvedValueOnce(
          crearRespuesta({ statusCode: 404, message: 'La excepción de pago no existe' }, 404),
        );

        await expect(obtenerExcepcionPago(99)).rejects.toMatchObject({
          estado: 404,
          mensajes: ['La excepción de pago no existe'],
        });
      });
    });

    describe('ejecutarAccionExcepcionPago', function () {
      const SOLICITUD = {
        accion: 'devolver_al_cliente' as const,
        nota: 'Devuelto por transferencia',
        fechaHecho: '2026-11-19T15:00:00.000Z',
        referencia: 'TRX-991',
        medioSalida: 'transferencia' as const,
        entregadoPorId: 1,
        versionEsperada: 2,
        claveIdempotencia: CLAVE,
      };

      it('envía un POST con el cuerpo exacto y devuelve el detalle', async function () {
        fetchSimulado.mockResolvedValueOnce(crearRespuesta(DETALLE_EXCEPCION, 201));
        const solicitud = { ...SOLICITUD };

        const resultado = await ejecutarAccionExcepcionPago(7, solicitud);

        expect(llamada().url).toBe('/api/finanzas/excepciones-pago/7/acciones');
        expect(llamada().opciones.method).toBe('POST');
        expect(llamada().opciones.body).toBe(JSON.stringify(SOLICITUD));
        expect(new Headers(llamada().opciones.headers).get('Content-Type')).toBe(
          'application/json',
        );
        expect(resultado).toEqual(DETALLE_EXCEPCION);
        expect(solicitud).toEqual(SOLICITUD);
      });

      it('no agrega ni calcula campos: una acción mínima viaja tal cual', async function () {
        fetchSimulado.mockResolvedValueOnce(crearRespuesta(DETALLE_EXCEPCION, 201));
        const minima = {
          accion: 'marcar_no_recibida' as const,
          nota: 'No llegó al banco',
          fechaHecho: '2026-11-19T15:00:00.000Z',
          versionEsperada: 1,
          claveIdempotencia: CLAVE,
        };

        await ejecutarAccionExcepcionPago(7, minima);

        expect(JSON.parse(llamada().opciones.body as string)).toEqual(minima);
      });

      it('un reintento idéntico acepta el 200 y reenvía la misma clave', async function () {
        fetchSimulado
          .mockResolvedValueOnce(new Response(null, { status: 503 }))
          .mockResolvedValueOnce(crearRespuesta(DETALLE_EXCEPCION, 200));

        await expect(ejecutarAccionExcepcionPago(7, SOLICITUD)).rejects.toMatchObject({
          estado: 503,
          mensajes: [MENSAJE_SIN_CONEXION],
        });
        const resultado = await ejecutarAccionExcepcionPago(7, SOLICITUD);

        expect(resultado).toEqual(DETALLE_EXCEPCION);
        expect(llamada(1).opciones.body).toBe(llamada(0).opciones.body);
      });

      it('propaga el 409 de versión con la versión actual en sus datos', async function () {
        const cuerpo = {
          statusCode: 409,
          message: 'La excepción cambió mientras la revisabas; vuelve a cargarla',
          error: 'Conflict',
          version: 3,
        };
        fetchSimulado.mockResolvedValueOnce(crearRespuesta(cuerpo, 409));

        const error = await ejecutarAccionExcepcionPago(7, SOLICITUD).catch(function (
          fallo: unknown,
        ) {
          return fallo;
        });

        expect(error).toBeInstanceOf(ErrorApi);
        expect(error).toMatchObject({
          estado: 409,
          mensajes: ['La excepción cambió mientras la revisabas; vuelve a cargarla'],
          datos: cuerpo,
        });
      });

      it.each([
        [409, 'Esta acción no está disponible para la excepción en su estado actual'],
        [409, 'La clave de idempotencia ya se usó en otra acción con datos distintos'],
        [400, 'La fecha del hecho no puede ser futura'],
        [403, 'No tienes permiso para realizar esta acción'],
      ])('propaga el error %s "%s"', async function (estado, mensaje) {
        const cuerpo = { statusCode: estado, message: estado === 400 ? [mensaje] : mensaje };
        fetchSimulado.mockResolvedValueOnce(crearRespuesta(cuerpo, estado));

        await expect(ejecutarAccionExcepcionPago(7, SOLICITUD)).rejects.toMatchObject({
          estado,
          mensajes: [mensaje],
          datos: cuerpo,
        });
      });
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

    it('la búsqueda forma parte de la clave, recortada, y vacía equivale a no enviarla', function () {
      const sinBusqueda = clavesFinanzas.listaFacturasPorCobrar({});

      expect(clavesFinanzas.listaFacturasPorCobrar({ busqueda: 'esquina' })).toEqual([
        'finanzas',
        'cobros',
        'facturas',
        'lista',
        { busqueda: 'esquina' },
      ]);
      expect(clavesFinanzas.listaFacturasPorCobrar({ busqueda: '  esquina ' })).toEqual(
        clavesFinanzas.listaFacturasPorCobrar({ busqueda: 'esquina' }),
      );
      expect(clavesFinanzas.listaFacturasPorCobrar({ busqueda: 'esquina' })).not.toEqual(
        clavesFinanzas.listaFacturasPorCobrar({ busqueda: 'norte' }),
      );
      expect(clavesFinanzas.listaFacturasPorCobrar({ busqueda: 'esquina' })).not.toEqual(
        sinBusqueda,
      );
      for (const busqueda of ['', '   ', undefined]) {
        expect(clavesFinanzas.listaFacturasPorCobrar({ busqueda })).toEqual(sinBusqueda);
      }
      expect(sinBusqueda).toEqual(['finanzas', 'cobros', 'facturas', 'lista', {}]);
      expect(clavesFinanzas.listaFacturasPorCobrar({ busqueda: 'esquina' }).slice(0, 3)).toEqual(
        clavesFinanzas.facturasPorCobrar,
      );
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

    it('las excepciones de pagos tienen claves propias para lista, filtros y detalle', function () {
      const filtro = { estado: 'abierta' as const, medio: 'efectivo' as const, pagina: 2 };

      expect(clavesFinanzas.excepcionesPago).toEqual(['finanzas', 'excepciones-pago']);
      expect(clavesFinanzas.listasExcepcionesPago).toEqual([
        'finanzas',
        'excepciones-pago',
        'lista',
      ]);
      expect(clavesFinanzas.listaExcepcionesPago(filtro)).toEqual([
        'finanzas',
        'excepciones-pago',
        'lista',
        filtro,
      ]);
      expect(clavesFinanzas.excepcionPago(7)).toEqual([
        'finanzas',
        'excepciones-pago',
        'detalle',
        7,
      ]);
      expect(clavesFinanzas.listaExcepcionesPago({})).not.toEqual(
        clavesFinanzas.listaExcepcionesPago(filtro),
      );
      for (const clave of [
        clavesFinanzas.listasExcepcionesPago,
        clavesFinanzas.listaExcepcionesPago(filtro),
        clavesFinanzas.excepcionPago(7),
      ]) {
        expect(clave.slice(0, 2)).toEqual(clavesFinanzas.excepcionesPago);
      }
      expect(clavesFinanzas.excepcionPago(7).slice(0, 3)).not.toEqual(
        clavesFinanzas.listasExcepcionesPago,
      );
      for (const otra of [
        clavesFinanzas.transferenciasEnRevision,
        clavesFinanzas.efectivoEnRevision,
        clavesFinanzas.cuadres,
      ]) {
        expect(otra.slice(0, 2)).not.toEqual(clavesFinanzas.excepcionesPago);
      }
    });
  });
});
