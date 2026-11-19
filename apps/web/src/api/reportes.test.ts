import type { ReporteProductos, ReporteUtilidad, ReporteVentas } from '@almacenity/tipos';
import { clavesFinanzas } from './finanzas';
import { ErrorApi, MENSAJE_SIN_CONEXION, mensajesDeError } from './cliente';
import {
  clavesReportes,
  obtenerReporteProductos,
  obtenerReporteUtilidad,
  obtenerReporteVentas,
} from './reportes';

const RUTA = '/api/reportes/ventas';
const FILTRO = { desde: '2026-11-01', hasta: '2026-11-30' };
const REPORTE: ReporteVentas = {
  desde: '2026-11-01',
  hasta: '2026-11-30',
  cantidad: 3,
  total: 150000.3,
  dias: [
    { fecha: '2026-11-02', cantidad: 2, total: 100000.1 },
    { fecha: '2026-11-15', cantidad: 1, total: 50000.2 },
  ],
};

const RUTA_UTILIDAD = '/api/reportes/utilidad';
const UTILIDAD: ReporteUtilidad = {
  desde: '2026-11-01',
  hasta: '2026-11-30',
  ventasBrutas: 150000.3,
  creditosAprobados: 20000.1,
  ventasNetas: 130000.2,
  costoVendido: 90000.05,
  utilidadBruta: 40000.15,
  margen: 0.3077,
  lineasSinCosto: 2,
  dias: [
    {
      fecha: '2026-11-02',
      ventasBrutas: 150000.3,
      creditosAprobados: 0,
      ventasNetas: 150000.3,
      costoVendido: 90000.05,
      utilidadBruta: 60000.25,
    },
    {
      fecha: '2026-11-20',
      ventasBrutas: 0,
      creditosAprobados: 20000.1,
      ventasNetas: -20000.1,
      costoVendido: 0,
      utilidadBruta: -20000.1,
    },
  ],
};

const RUTA_PRODUCTOS = '/api/reportes/productos';
const PRODUCTOS: ReporteProductos = {
  desde: '2026-11-01',
  hasta: '2026-11-30',
  limite: 20,
  total: 2,
  productos: [
    {
      posicion: 1,
      producto: { codigo: 'CAM-1', nombre: 'Camiseta' },
      variante: { codigo: 'CAM-1-R', nombre: 'Roja' },
      unidadesEntregadas: 12,
      ventasBrutas: 240000.5,
    },
    {
      posicion: 2,
      producto: { codigo: 'ESC-1', nombre: 'Escoba' },
      variante: null,
      unidadesEntregadas: 4,
      ventasBrutas: 32000,
    },
  ],
};

function crearRespuesta(cuerpo: unknown, estado = 200): Response {
  return new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('api de reportes', function () {
  const fetchSimulado = vi.fn<typeof fetch>();

  beforeEach(function () {
    fetchSimulado.mockReset();
    fetchSimulado.mockImplementation(function () {
      return Promise.resolve(crearRespuesta(REPORTE));
    });
    vi.stubGlobal('fetch', fetchSimulado);
  });

  afterEach(function () {
    vi.unstubAllGlobals();
  });

  function llamada(indice = 0) {
    const [url, opciones] = fetchSimulado.mock.calls[indice];
    return { url: url as string, opciones: opciones as RequestInit };
  }

  describe('obtenerReporteVentas', function () {
    it('consulta la ruta con GET, sin cuerpo, y devuelve el reporte sin transformarlo', async function () {
      const resultado = await obtenerReporteVentas(FILTRO);

      expect(fetchSimulado).toHaveBeenCalledTimes(1);
      expect(new URL(llamada().url, 'http://localhost').pathname).toBe(RUTA);
      expect(llamada().opciones.method).toBe('GET');
      expect(llamada().opciones.body).toBeUndefined();
      expect(resultado).toEqual(REPORTE);
    });

    it('envía desde y hasta, en ese orden y sin otros parámetros', async function () {
      await obtenerReporteVentas(FILTRO);

      expect(llamada().url).toBe(`${RUTA}?desde=2026-11-01&hasta=2026-11-30`);
      const url = new URL(llamada().url, 'http://localhost');
      expect(Object.fromEntries(url.searchParams)).toEqual(FILTRO);
    });

    it('con desde igual a hasta envía ambos', async function () {
      await obtenerReporteVentas({ desde: '2026-11-18', hasta: '2026-11-18' });

      expect(llamada().url).toBe(`${RUTA}?desde=2026-11-18&hasta=2026-11-18`);
    });

    it('codifica los valores y envía los vacíos para que la api los valide', async function () {
      await obtenerReporteVentas({ desde: '', hasta: '2026-11-30&x=1' });

      const url = new URL(llamada().url, 'http://localhost');
      expect(url.searchParams.get('desde')).toBe('');
      expect(url.searchParams.get('hasta')).toBe('2026-11-30&x=1');
      expect([...url.searchParams.keys()]).toEqual(['desde', 'hasta']);
    });

    it('devuelve un reporte vacío tal como llega', async function () {
      const vacio: ReporteVentas = { ...REPORTE, cantidad: 0, total: 0, dias: [] };
      fetchSimulado.mockResolvedValueOnce(crearRespuesta(vacio));

      expect(await obtenerReporteVentas(FILTRO)).toEqual(vacio);
    });

    it.each([
      [400, 'La fecha desde no puede ser posterior a la fecha hasta'],
      [401, 'Tu sesión expiró'],
      [403, 'No tienes permiso para realizar esta acción'],
      [500, 'Error del servidor'],
    ])('propaga el error %s de la api con sus datos', async function (estado, mensaje) {
      const cuerpo = { statusCode: estado, message: mensaje };
      fetchSimulado.mockResolvedValueOnce(crearRespuesta(cuerpo, estado));

      const error = await obtenerReporteVentas({ desde: '2026-11-30', hasta: '2026-11-01' }).catch(
        function (fallo: unknown) {
          return fallo;
        },
      );

      expect(error).toBeInstanceOf(ErrorApi);
      expect(error).toMatchObject({ estado, mensajes: [mensaje], datos: cuerpo });
    });

    it('propaga los mensajes de validación como lista', async function () {
      const cuerpo = {
        statusCode: 400,
        message: ['La fecha desde debe tener el formato AAAA-MM-DD'],
      };
      fetchSimulado.mockResolvedValueOnce(crearRespuesta(cuerpo, 400));

      const error = await obtenerReporteVentas({ desde: '2026-1-1', hasta: '2026-11-30' }).catch(
        function (fallo: unknown) {
          return fallo;
        },
      );

      expect(error).toMatchObject({
        estado: 400,
        mensajes: ['La fecha desde debe tener el formato AAAA-MM-DD'],
        datos: cuerpo,
      });
    });

    it('sin conexión propaga el fallo de red', async function () {
      const fallo = new TypeError('Failed to fetch');
      fetchSimulado.mockRejectedValueOnce(fallo);

      const error = await obtenerReporteVentas(FILTRO).catch(function (rechazo: unknown) {
        return rechazo;
      });

      expect(error).toBe(fallo);
      expect(mensajesDeError(error)).toEqual([MENSAJE_SIN_CONEXION]);
    });
  });

  describe('obtenerReporteUtilidad', function () {
    beforeEach(function () {
      fetchSimulado.mockImplementation(function () {
        return Promise.resolve(crearRespuesta(UTILIDAD));
      });
    });

    it('consulta la ruta de utilidad con GET, sin cuerpo, y devuelve el reporte sin transformarlo', async function () {
      const resultado = await obtenerReporteUtilidad(FILTRO);

      expect(fetchSimulado).toHaveBeenCalledTimes(1);
      expect(new URL(llamada().url, 'http://localhost').pathname).toBe(RUTA_UTILIDAD);
      expect(llamada().opciones.method).toBe('GET');
      expect(llamada().opciones.body).toBeUndefined();
      expect(resultado).toEqual(UTILIDAD);
    });

    it('envía desde y hasta, en ese orden y sin otros parámetros', async function () {
      await obtenerReporteUtilidad(FILTRO);

      expect(llamada().url).toBe(`${RUTA_UTILIDAD}?desde=2026-11-01&hasta=2026-11-30`);
      const url = new URL(llamada().url, 'http://localhost');
      expect(Object.fromEntries(url.searchParams)).toEqual(FILTRO);
    });

    it('con desde igual a hasta envía ambos', async function () {
      await obtenerReporteUtilidad({ desde: '2026-11-18', hasta: '2026-11-18' });

      expect(llamada().url).toBe(`${RUTA_UTILIDAD}?desde=2026-11-18&hasta=2026-11-18`);
    });

    it('codifica los valores y envía los vacíos para que la api los valide', async function () {
      await obtenerReporteUtilidad({ desde: '', hasta: '2026-11-30&x=1' });

      const url = new URL(llamada().url, 'http://localhost');
      expect(url.searchParams.get('desde')).toBe('');
      expect(url.searchParams.get('hasta')).toBe('2026-11-30&x=1');
      expect([...url.searchParams.keys()]).toEqual(['desde', 'hasta']);
    });

    it('conserva el margen null y un reporte vacío tal como llegan', async function () {
      const vacio: ReporteUtilidad = {
        ...UTILIDAD,
        ventasBrutas: 0,
        creditosAprobados: 0,
        ventasNetas: 0,
        costoVendido: 0,
        utilidadBruta: 0,
        margen: null,
        lineasSinCosto: 0,
        dias: [],
      };
      fetchSimulado.mockResolvedValueOnce(crearRespuesta(vacio));

      expect(await obtenerReporteUtilidad(FILTRO)).toEqual(vacio);
    });

    it.each([
      [400, 'La fecha desde no puede ser posterior a la fecha hasta'],
      [401, 'Tu sesión expiró'],
      [403, 'No tienes permiso para realizar esta acción'],
      [500, 'Error del servidor'],
    ])('propaga el error %s de la api con sus datos', async function (estado, mensaje) {
      const cuerpo = { statusCode: estado, message: mensaje };
      fetchSimulado.mockResolvedValueOnce(crearRespuesta(cuerpo, estado));

      const error = await obtenerReporteUtilidad({
        desde: '2026-11-30',
        hasta: '2026-11-01',
      }).catch(function (fallo: unknown) {
        return fallo;
      });

      expect(error).toBeInstanceOf(ErrorApi);
      expect(error).toMatchObject({ estado, mensajes: [mensaje], datos: cuerpo });
    });

    it('propaga los mensajes de validación como lista', async function () {
      const cuerpo = { statusCode: 400, message: ['La fecha hasta es obligatoria'] };
      fetchSimulado.mockResolvedValueOnce(crearRespuesta(cuerpo, 400));

      const error = await obtenerReporteUtilidad({ desde: '2026-11-01', hasta: '' }).catch(
        function (fallo: unknown) {
          return fallo;
        },
      );

      expect(error).toMatchObject({
        estado: 400,
        mensajes: ['La fecha hasta es obligatoria'],
        datos: cuerpo,
      });
    });

    it('sin conexión propaga el fallo de red', async function () {
      const fallo = new TypeError('Failed to fetch');
      fetchSimulado.mockRejectedValueOnce(fallo);

      const error = await obtenerReporteUtilidad(FILTRO).catch(function (rechazo: unknown) {
        return rechazo;
      });

      expect(error).toBe(fallo);
      expect(mensajesDeError(error)).toEqual([MENSAJE_SIN_CONEXION]);
    });
  });

  describe('claves de consulta', function () {
    it('el reporte de ventas cuelga de reportes y ventas con desde y hasta', function () {
      const clave = clavesReportes.reporteVentas(FILTRO);

      expect(clavesReportes.todas).toEqual(['reportes']);
      expect(clavesReportes.ventas).toEqual(['reportes', 'ventas']);
      expect(clave).toEqual(['reportes', 'ventas', '2026-11-01', '2026-11-30']);
      expect(clave.slice(0, 2)).toEqual(clavesReportes.ventas);
      expect(clave.slice(0, 1)).toEqual(clavesReportes.todas);
    });

    it('cambia con cada fecha y no las confunde entre sí', function () {
      const clave = clavesReportes.reporteVentas(FILTRO);

      expect(clave).not.toEqual(clavesReportes.reporteVentas({ ...FILTRO, desde: '2026-11-02' }));
      expect(clave).not.toEqual(clavesReportes.reporteVentas({ ...FILTRO, hasta: '2026-11-29' }));
      expect(
        clavesReportes.reporteVentas({ desde: '2026-11-01', hasta: '2026-11-02' }),
      ).not.toEqual(clavesReportes.reporteVentas({ desde: '2026-11-02', hasta: '2026-11-01' }));
      expect(clavesReportes.reporteVentas({ ...FILTRO })).toEqual(clave);
    });

    it('no comparte prefijo con las claves de finanzas', function () {
      expect(clavesReportes.todas).not.toEqual(clavesFinanzas.todas);
      expect(clavesReportes.reporteVentas(FILTRO)[0]).not.toBe(clavesFinanzas.todas[0]);
    });
  });

  describe('claves del reporte de utilidad', function () {
    it('cuelgan de reportes y utilidad con desde y hasta', function () {
      const clave = clavesReportes.reporteUtilidad(FILTRO);

      expect(clavesReportes.utilidad).toEqual(['reportes', 'utilidad']);
      expect(clave).toEqual(['reportes', 'utilidad', '2026-11-01', '2026-11-30']);
      expect(clave.slice(0, 2)).toEqual(clavesReportes.utilidad);
      expect(clave.slice(0, 1)).toEqual(clavesReportes.todas);
    });

    it('son distintas de las del reporte de ventas para las mismas fechas', function () {
      const utilidad = clavesReportes.reporteUtilidad(FILTRO);
      const ventas = clavesReportes.reporteVentas(FILTRO);

      expect(utilidad).not.toEqual(ventas);
      expect(utilidad.slice(0, 2)).not.toEqual(ventas.slice(0, 2));
      expect(clavesReportes.utilidad).not.toEqual(clavesReportes.ventas);
      expect(ventas.slice(0, 2)).not.toEqual(clavesReportes.utilidad);
    });

    it('cambian con cada fecha y no las confunden entre sí', function () {
      const clave = clavesReportes.reporteUtilidad(FILTRO);

      expect(clave).not.toEqual(clavesReportes.reporteUtilidad({ ...FILTRO, desde: '2026-11-02' }));
      expect(clave).not.toEqual(clavesReportes.reporteUtilidad({ ...FILTRO, hasta: '2026-11-29' }));
      expect(
        clavesReportes.reporteUtilidad({ desde: '2026-11-01', hasta: '2026-11-02' }),
      ).not.toEqual(clavesReportes.reporteUtilidad({ desde: '2026-11-02', hasta: '2026-11-01' }));
      expect(clavesReportes.reporteUtilidad({ ...FILTRO })).toEqual(clave);
    });
  });

  describe('obtenerReporteProductos', function () {
    beforeEach(function () {
      fetchSimulado.mockImplementation(function () {
        return Promise.resolve(crearRespuesta(PRODUCTOS));
      });
    });

    it('consulta la ruta con GET, desde y hasta, y devuelve el ranking sin transformarlo', async function () {
      const resultado = await obtenerReporteProductos(FILTRO);

      expect(llamada().url).toBe(`${RUTA_PRODUCTOS}?desde=2026-11-01&hasta=2026-11-30`);
      expect(llamada().opciones.method).toBe('GET');
      expect(llamada().opciones.body).toBeUndefined();
      expect(resultado).toEqual(PRODUCTOS);
    });

    it('codifica los valores y envía los vacíos para que la api los valide', async function () {
      await obtenerReporteProductos({ desde: '', hasta: '2026-11-30&limite=99' });

      const url = new URL(llamada().url, 'http://localhost');
      expect([...url.searchParams.keys()]).toEqual(['desde', 'hasta']);
      expect(url.searchParams.get('hasta')).toBe('2026-11-30&limite=99');
    });

    it.each([
      [400, 'La fecha desde no puede ser posterior a la fecha hasta'],
      [403, 'No tienes permiso para realizar esta acción'],
      [500, 'Error del servidor'],
    ])('propaga el error %s de la api con sus datos', async function (estado, mensaje) {
      const cuerpo = { statusCode: estado, message: mensaje };
      fetchSimulado.mockResolvedValueOnce(crearRespuesta(cuerpo, estado));

      const error = await obtenerReporteProductos(FILTRO).catch(function (fallo: unknown) {
        return fallo;
      });

      expect(error).toBeInstanceOf(ErrorApi);
      expect(error).toMatchObject({ estado, mensajes: [mensaje], datos: cuerpo });
    });

    it('sin conexión propaga el fallo de red', async function () {
      const fallo = new TypeError('Failed to fetch');
      fetchSimulado.mockRejectedValueOnce(fallo);

      const error = await obtenerReporteProductos(FILTRO).catch(function (rechazo: unknown) {
        return rechazo;
      });

      expect(error).toBe(fallo);
      expect(mensajesDeError(error)).toEqual([MENSAJE_SIN_CONEXION]);
    });
  });

  describe('claves del reporte de productos', function () {
    it('cuelgan de reportes y productos con ambas fechas, separadas de ventas y utilidad', function () {
      const clave = clavesReportes.reporteProductos(FILTRO);

      expect(clavesReportes.productos).toEqual(['reportes', 'productos']);
      expect(clave).toEqual(['reportes', 'productos', '2026-11-01', '2026-11-30']);
      expect(clave.slice(0, 1)).toEqual(clavesReportes.todas);
      expect(clave.slice(0, 2)).not.toEqual(clavesReportes.ventas);
      expect(clave.slice(0, 2)).not.toEqual(clavesReportes.utilidad);
      expect(clave).not.toEqual(
        clavesReportes.reporteProductos({ ...FILTRO, hasta: '2026-11-29' }),
      );
      expect(
        clavesReportes.reporteProductos({ desde: '2026-11-01', hasta: '2026-11-02' }),
      ).not.toEqual(clavesReportes.reporteProductos({ desde: '2026-11-02', hasta: '2026-11-01' }));
    });
  });
});
