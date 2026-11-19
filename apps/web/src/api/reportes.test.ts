import type { ReporteVentas } from '@almacenity/tipos';
import { clavesFinanzas } from './finanzas';
import { ErrorApi, MENSAJE_SIN_CONEXION, mensajesDeError } from './cliente';
import { clavesReportes, obtenerReporteVentas } from './reportes';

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
});
