import { abrirCanalEventos, crearLectorBloques, RUTA_EVENTOS } from './canalEventos';

interface FlujoControlado {
  respuesta: Response;
  enviar(texto: string): void;
  terminar(): void;
}

function crearFlujo(estado = 200): FlujoControlado {
  const codificador = new TextEncoder();
  let control: ReadableStreamDefaultController<Uint8Array> | null = null;
  const cuerpo = new ReadableStream<Uint8Array>({
    start: function (controlador) {
      control = controlador;
    },
  });
  return {
    respuesta: new Response(cuerpo, { status: estado }),
    enviar: function (texto) {
      control?.enqueue(codificador.encode(texto));
    },
    terminar: function () {
      control?.close();
    },
  };
}

const ESPERAS = [100, 200, 400];

describe('canal de eventos en tiempo real', function () {
  describe('lector de bloques SSE', function () {
    it('extrae el tipo de cada evento completo, aunque llegue partido en trozos', function () {
      const lector = crearLectorBloques();

      expect(lector.agregar('event: conec')).toEqual([]);
      expect(lector.agregar('tado\ndata: {}\n\nevent: pedidos\ndata: {}\n')).toEqual(['conectado']);
      expect(lector.agregar('\n')).toEqual(['pedidos']);
    });

    it('acepta finales de línea CRLF e ignora bloques sin tipo', function () {
      const lector = crearLectorBloques();

      expect(lector.agregar(': comentario\r\n\r\nevent: latido\r\ndata: {}\r\n\r\n')).toEqual([
        'latido',
      ]);
    });
  });

  describe('conexión', function () {
    let fetchSimulado: ReturnType<typeof vi.fn>;
    let cerrar: (() => void) | null;

    beforeEach(function () {
      vi.useFakeTimers();
      fetchSimulado = vi.fn();
      vi.stubGlobal('fetch', fetchSimulado);
      cerrar = null;
    });

    afterEach(function () {
      cerrar?.();
      vi.unstubAllGlobals();
      vi.useRealTimers();
    });

    it('se conecta con el código de empresa en el encabezado, no en la URL, y entrega los eventos', async function () {
      const flujo = crearFlujo();
      fetchSimulado.mockResolvedValue(flujo.respuesta);
      const eventos: string[] = [];

      cerrar = abrirCanalEventos({
        codigoEmpresa: 'bodega',
        alEvento: function (tipo) {
          eventos.push(tipo);
        },
      });
      flujo.enviar('event: conectado\ndata: {}\n\nevent: pedidos\ndata: {}\n\n');
      await vi.waitFor(function () {
        expect(eventos).toEqual(['conectado', 'pedidos']);
      });

      expect(fetchSimulado).toHaveBeenCalledTimes(1);
      const [url, opciones] = fetchSimulado.mock.calls[0] as [string, RequestInit];
      expect(url).toBe(RUTA_EVENTOS);
      expect(url).not.toContain('bodega');
      const encabezados = new Headers(opciones.headers);
      expect(encabezados.get('X-Almacenity-Empresa')).toBe('bodega');
      expect(encabezados.has('Authorization')).toBe(false);
    });

    it('reconecta con espera creciente cuando se cae la conexión', async function () {
      fetchSimulado.mockRejectedValue(new TypeError('sin red'));

      cerrar = abrirCanalEventos({
        codigoEmpresa: 'bodega',
        alEvento: vi.fn(),
        esperas: ESPERAS,
      });
      await vi.advanceTimersByTimeAsync(0);
      expect(fetchSimulado).toHaveBeenCalledTimes(1);

      await vi.advanceTimersByTimeAsync(99);
      expect(fetchSimulado).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(fetchSimulado).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(200);
      expect(fetchSimulado).toHaveBeenCalledTimes(3);
      await vi.advanceTimersByTimeAsync(400);
      expect(fetchSimulado).toHaveBeenCalledTimes(4);
      await vi.advanceTimersByTimeAsync(400);
      expect(fetchSimulado).toHaveBeenCalledTimes(5);
    });

    it('cuando el servidor cierra el flujo, reconecta y avisa de nuevo al conectar', async function () {
      const primero = crearFlujo();
      const segundo = crearFlujo();
      fetchSimulado
        .mockResolvedValueOnce(primero.respuesta)
        .mockResolvedValueOnce(segundo.respuesta);
      const eventos: string[] = [];

      cerrar = abrirCanalEventos({
        codigoEmpresa: 'bodega',
        alEvento: function (tipo) {
          eventos.push(tipo);
        },
        esperas: ESPERAS,
      });
      primero.enviar('event: conectado\ndata: {}\n\n');
      await vi.advanceTimersByTimeAsync(0);
      primero.terminar();
      await vi.advanceTimersByTimeAsync(100);
      segundo.enviar('event: conectado\ndata: {}\n\n');
      await vi.advanceTimersByTimeAsync(0);

      expect(fetchSimulado).toHaveBeenCalledTimes(2);
      expect(eventos).toEqual(['conectado', 'conectado']);
    });

    it('después de recibir eventos reinicia la espera de reconexión', async function () {
      const flujo = crearFlujo();
      fetchSimulado
        .mockRejectedValueOnce(new TypeError('sin red'))
        .mockRejectedValueOnce(new TypeError('sin red'))
        .mockResolvedValueOnce(flujo.respuesta)
        .mockRejectedValue(new TypeError('sin red'));

      cerrar = abrirCanalEventos({
        codigoEmpresa: 'bodega',
        alEvento: vi.fn(),
        esperas: ESPERAS,
      });
      await vi.advanceTimersByTimeAsync(300);
      expect(fetchSimulado).toHaveBeenCalledTimes(3);
      flujo.enviar('event: conectado\ndata: {}\n\n');
      flujo.terminar();
      await vi.advanceTimersByTimeAsync(0);
      await vi.advanceTimersByTimeAsync(100);

      expect(fetchSimulado).toHaveBeenCalledTimes(4);
    });

    it.each([401, 403])('con %i deja de intentar', async function (estado) {
      fetchSimulado.mockResolvedValue(new Response(null, { status: estado }));

      cerrar = abrirCanalEventos({
        codigoEmpresa: 'bodega',
        alEvento: vi.fn(),
        esperas: ESPERAS,
      });
      await vi.advanceTimersByTimeAsync(5000);

      expect(fetchSimulado).toHaveBeenCalledTimes(1);
    });

    it('un error del servidor sí reintenta', async function () {
      fetchSimulado.mockResolvedValue(new Response(null, { status: 503 }));

      cerrar = abrirCanalEventos({
        codigoEmpresa: 'bodega',
        alEvento: vi.fn(),
        esperas: ESPERAS,
      });
      await vi.advanceTimersByTimeAsync(100);

      expect(fetchSimulado).toHaveBeenCalledTimes(2);
    });

    it('al cerrar aborta la conexión y cancela la reconexión pendiente', async function () {
      const flujo = crearFlujo();
      fetchSimulado.mockResolvedValueOnce(flujo.respuesta).mockRejectedValue(new Error('x'));
      const eventos: string[] = [];
      const cerrarCanal = abrirCanalEventos({
        codigoEmpresa: 'bodega',
        alEvento: function (tipo) {
          eventos.push(tipo);
        },
        esperas: ESPERAS,
      });
      await vi.advanceTimersByTimeAsync(0);
      const senal = (fetchSimulado.mock.calls[0] as [string, RequestInit])[1].signal as AbortSignal;

      cerrarCanal();
      flujo.enviar('event: pedidos\ndata: {}\n\n');
      await vi.advanceTimersByTimeAsync(5000);

      expect(senal.aborted).toBe(true);
      expect(fetchSimulado).toHaveBeenCalledTimes(1);
      expect(eventos).toEqual([]);
    });

    it('al cerrar durante la espera de reconexión no vuelve a conectar', async function () {
      fetchSimulado.mockRejectedValue(new TypeError('sin red'));
      const cerrarCanal = abrirCanalEventos({
        codigoEmpresa: 'bodega',
        alEvento: vi.fn(),
        esperas: ESPERAS,
      });
      await vi.advanceTimersByTimeAsync(0);

      cerrarCanal();
      await vi.advanceTimersByTimeAsync(5000);

      expect(fetchSimulado).toHaveBeenCalledTimes(1);
    });
  });
});
