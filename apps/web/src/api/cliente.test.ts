import { CODIGO_EMPRESA_SUSPENDIDA, MENSAJE_EMPRESA_SUSPENDIDA } from '@almacenity/tipos';
import {
  alEmpresaSuspendida,
  alSesionExpirada,
  esErrorEmpresaSuspendida,
  ErrorApi,
  MENSAJE_ERROR_INESPERADO,
  MENSAJE_SIN_CONEXION,
  solicitar,
} from './cliente';
import { guardarEmpresaPestana, guardarToken } from '../sesion/almacenamiento';

function crearRespuesta(estado: number, cuerpo: unknown): Response {
  return new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('solicitar', function () {
  const fetchSimulado = vi.fn<typeof fetch>();

  beforeEach(function () {
    localStorage.clear();
    sessionStorage.clear();
    fetchSimulado.mockReset();
    vi.stubGlobal('fetch', fetchSimulado);
  });

  afterEach(function () {
    vi.unstubAllGlobals();
  });

  it('antepone /api y agrega el encabezado Authorization cuando hay token', async function () {
    guardarToken('token-de-prueba');
    fetchSimulado.mockResolvedValue(crearRespuesta(200, { estado: 'ok' }));

    const respuesta = await solicitar<{ estado: string }>('/salud');

    expect(respuesta).toEqual({ estado: 'ok' });
    const [url, inicializacion] = fetchSimulado.mock.calls[0];
    expect(url).toBe('/api/salud');
    expect(new Headers(inicializacion?.headers).get('Authorization')).toBe(
      'Bearer token-de-prueba',
    );
  });

  it('en una pestaña con código de empresa envía X-Almacenity-Empresa y no el token heredado', async function () {
    guardarToken('token-de-prueba');
    guardarEmpresaPestana('bodega');
    fetchSimulado.mockResolvedValue(crearRespuesta(200, []));

    await solicitar('/seguridad/sesiones');

    const [, inicializacion] = fetchSimulado.mock.calls[0];
    const encabezados = new Headers(inicializacion?.headers);
    expect(encabezados.get('X-Almacenity-Empresa')).toBe('bodega');
    expect(encabezados.has('Authorization')).toBe(false);
  });

  it('un 401 de la entrada central no dispara el manejador de sesión expirada', async function () {
    const manejador = vi.fn();
    const quitar = alSesionExpirada(manejador);
    fetchSimulado.mockResolvedValue(crearRespuesta(401, { message: 'genérico' }));

    await expect(
      solicitar('/seguridad/entrada', { metodo: 'POST', cuerpo: {} }),
    ).rejects.toBeInstanceOf(ErrorApi);

    expect(manejador).not.toHaveBeenCalled();
    quitar();
  });

  it('no agrega Authorization sin token y envía el cuerpo como JSON', async function () {
    fetchSimulado.mockResolvedValue(crearRespuesta(200, {}));

    await solicitar('/seguridad/iniciar-sesion', { metodo: 'POST', cuerpo: { telefono: '1' } });

    const [, inicializacion] = fetchSimulado.mock.calls[0];
    const encabezados = new Headers(inicializacion?.headers);
    expect(encabezados.has('Authorization')).toBe(false);
    expect(encabezados.get('Content-Type')).toBe('application/json');
    expect(inicializacion?.method).toBe('POST');
    expect(inicializacion?.body).toBe('{"telefono":"1"}');
  });

  it('convierte un 400 con message string[] en ErrorApi', async function () {
    fetchSimulado.mockResolvedValue(
      crearRespuesta(400, {
        message: ['El teléfono es obligatorio', 'La contraseña es obligatoria'],
        error: 'Bad Request',
        statusCode: 400,
      }),
    );

    const error: unknown = await solicitar('/seguridad/iniciar-sesion', {
      metodo: 'POST',
      cuerpo: {},
    }).catch(function (motivo: unknown) {
      return motivo;
    });

    expect(error).toBeInstanceOf(ErrorApi);
    expect(error).toMatchObject({
      estado: 400,
      mensajes: ['El teléfono es obligatorio', 'La contraseña es obligatoria'],
    });
  });

  it('convierte un 401 con message string en ErrorApi y dispara alSesionExpirada', async function () {
    const manejador = vi.fn();
    const quitarManejador = alSesionExpirada(manejador);
    fetchSimulado.mockResolvedValue(
      crearRespuesta(401, { message: 'Unauthorized', statusCode: 401 }),
    );

    const error: unknown = await solicitar('/seguridad/perfil').catch(function (motivo: unknown) {
      return motivo;
    });

    expect(error).toBeInstanceOf(ErrorApi);
    expect(error).toMatchObject({ estado: 401, mensajes: ['Unauthorized'] });
    expect(manejador).toHaveBeenCalledTimes(1);
    quitarManejador();
  });

  it('un 403 EMPRESA_SUSPENDIDA con sesión dispara alEmpresaSuspendida y conserva el código', async function () {
    guardarToken('token-de-prueba');
    const manejador = vi.fn();
    const quitarManejador = alEmpresaSuspendida(manejador);
    fetchSimulado.mockResolvedValue(
      crearRespuesta(403, {
        statusCode: 403,
        message: MENSAJE_EMPRESA_SUSPENDIDA,
        error: 'Forbidden',
        codigo: CODIGO_EMPRESA_SUSPENDIDA,
      }),
    );

    const error: unknown = await solicitar('/inventario/cuartos', { metodo: 'POST' }).catch(
      function (motivo: unknown) {
        return motivo;
      },
    );

    expect(esErrorEmpresaSuspendida(error)).toBe(true);
    expect(error).toMatchObject({ estado: 403, mensajes: [MENSAJE_EMPRESA_SUSPENDIDA] });
    expect(manejador).toHaveBeenCalledTimes(1);
    quitarManejador();
  });

  it('un 403 sin el código, sin sesión o en el inicio de sesión no dispara alEmpresaSuspendida', async function () {
    const manejador = vi.fn();
    const quitarManejador = alEmpresaSuspendida(manejador);
    const suspendida = {
      statusCode: 403,
      message: MENSAJE_EMPRESA_SUSPENDIDA,
      codigo: CODIGO_EMPRESA_SUSPENDIDA,
    };
    fetchSimulado.mockResolvedValueOnce(crearRespuesta(403, suspendida));
    const sinSesion: unknown = await solicitar('/seguridad/registro', { metodo: 'POST' }).catch(
      function (motivo: unknown) {
        return motivo;
      },
    );
    expect(esErrorEmpresaSuspendida(sinSesion)).toBe(true);

    guardarToken('token-de-prueba');
    fetchSimulado.mockResolvedValueOnce(crearRespuesta(403, suspendida));
    await expect(solicitar('/seguridad/iniciar-sesion', { metodo: 'POST' })).rejects.toBeInstanceOf(
      ErrorApi,
    );
    fetchSimulado.mockResolvedValueOnce(
      crearRespuesta(403, { statusCode: 403, message: 'Forbidden resource' }),
    );
    const otro: unknown = await solicitar('/inventario/cuartos', { metodo: 'POST' }).catch(
      function (motivo: unknown) {
        return motivo;
      },
    );

    expect(esErrorEmpresaSuspendida(otro)).toBe(false);
    expect(esErrorEmpresaSuspendida(new Error('x'))).toBe(false);
    expect(manejador).not.toHaveBeenCalled();
    quitarManejador();
  });

  it('un 401 en el catálogo público no dispara alSesionExpirada', async function () {
    const manejador = vi.fn();
    const quitarManejador = alSesionExpirada(manejador);
    fetchSimulado.mockResolvedValue(
      crearRespuesta(401, { message: 'La sesión no es válida o expiró', statusCode: 401 }),
    );

    await expect(solicitar('/catalogo/productos')).rejects.toBeInstanceOf(ErrorApi);
    await expect(solicitar('/catalogo/productos/7')).rejects.toBeInstanceOf(ErrorApi);

    expect(manejador).not.toHaveBeenCalled();
    quitarManejador();
  });

  it('el catálogo se consulta sin token y sin encabezado Authorization', async function () {
    fetchSimulado.mockResolvedValue(crearRespuesta(200, []));

    await solicitar('/catalogo/categorias');

    const [url, inicializacion] = fetchSimulado.mock.calls[0];
    expect(url).toBe('/api/catalogo/categorias');
    expect(new Headers(inicializacion?.headers).has('Authorization')).toBe(false);
  });

  it('no dispara alSesionExpirada con un 401 de iniciar-sesion', async function () {
    const manejador = vi.fn();
    const quitarManejador = alSesionExpirada(manejador);
    fetchSimulado.mockResolvedValue(
      crearRespuesta(401, { message: 'Credenciales inválidas', statusCode: 401 }),
    );

    await expect(
      solicitar('/seguridad/iniciar-sesion', { metodo: 'POST', cuerpo: {} }),
    ).rejects.toMatchObject({ estado: 401, mensajes: ['Credenciales inválidas'] });
    expect(manejador).not.toHaveBeenCalled();
    quitarManejador();
  });

  it('un 503 de la API conserva su explicación', async function () {
    fetchSimulado.mockResolvedValue(
      crearRespuesta(503, { message: 'Inténtalo más tarde.', statusCode: 503 }),
    );

    await expect(solicitar('/salud')).rejects.toMatchObject({
      estado: 503,
      mensajes: ['Inténtalo más tarde.'],
    });
  });

  it.each([502, 504])(
    'convierte un %i en el mensaje de conexión aunque traiga JSON',
    async function (estado: number) {
      fetchSimulado.mockResolvedValue(
        crearRespuesta(estado, { message: 'Bad Gateway', statusCode: estado }),
      );

      await expect(solicitar('/salud')).rejects.toMatchObject({
        estado,
        mensajes: [MENSAJE_SIN_CONEXION],
      });
    },
  );

  it('convierte un 500 sin cuerpo JSON en el mensaje de conexión', async function () {
    fetchSimulado.mockResolvedValue(
      new Response('<html>Internal Server Error</html>', {
        status: 500,
        headers: { 'Content-Type': 'text/html' },
      }),
    );

    await expect(solicitar('/salud')).rejects.toMatchObject({
      estado: 500,
      mensajes: [MENSAJE_SIN_CONEXION],
    });
  });

  it('conserva el mensaje de un 500 con cuerpo JSON de la api', async function () {
    fetchSimulado.mockResolvedValue(
      crearRespuesta(500, { message: 'Internal server error', statusCode: 500 }),
    );

    await expect(solicitar('/salud')).rejects.toMatchObject({
      estado: 500,
      mensajes: ['Internal server error'],
    });
  });

  it('envía un FormData sin Content-Type JSON para que el navegador ponga el boundary', async function () {
    guardarToken('token-de-prueba');
    fetchSimulado.mockResolvedValue(crearRespuesta(201, { id: 1 }));
    const formulario = new FormData();
    formulario.append('foto', new Blob(['contenido'], { type: 'image/jpeg' }), 'foto.jpg');

    await solicitar('/inventario/productos/7/fotos', { metodo: 'POST', cuerpo: formulario });

    const [, inicializacion] = fetchSimulado.mock.calls[0];
    const encabezados = new Headers(inicializacion?.headers);
    expect(inicializacion?.body).toBe(formulario);
    expect(encabezados.has('Content-Type')).toBe(false);
    expect(encabezados.get('Authorization')).toBe('Bearer token-de-prueba');
  });

  it('sin message usa el respaldo en español según el código, nunca statusText', async function () {
    fetchSimulado.mockResolvedValueOnce(crearRespuesta(500, { statusCode: 500 }));
    fetchSimulado.mockResolvedValueOnce(
      new Response('<html>Payload Too Large</html>', {
        status: 413,
        statusText: 'Payload Too Large',
        headers: { 'Content-Type': 'text/html' },
      }),
    );
    fetchSimulado.mockResolvedValueOnce(
      new Response('', { status: 418, statusText: "I'm a Teapot" }),
    );

    await expect(solicitar('/inventario/productos')).rejects.toMatchObject({
      estado: 500,
      mensajes: [MENSAJE_ERROR_INESPERADO],
    });
    await expect(solicitar('/inventario/productos')).rejects.toMatchObject({
      estado: 413,
      mensajes: ['La petición es demasiado grande'],
    });
    await expect(solicitar('/inventario/productos')).rejects.toMatchObject({
      estado: 418,
      mensajes: [MENSAJE_ERROR_INESPERADO],
    });
  });
});

describe('ErrorApi conserva el cuerpo', function () {
  const fetchSimulado = vi.fn<typeof fetch>();

  beforeEach(function () {
    fetchSimulado.mockReset();
    vi.stubGlobal('fetch', fetchSimulado);
  });

  afterEach(function () {
    vi.unstubAllGlobals();
  });

  it('guarda el cuerpo completo en datos además de los mensajes', async function () {
    const cuerpo = {
      statusCode: 409,
      message: 'Algunos productos no tienen stock suficiente',
      error: 'Conflict',
      lineas: [{ varianteId: 8 }],
    };
    fetchSimulado.mockResolvedValue(crearRespuesta(409, cuerpo));

    const error = await solicitar('/ventas/pedidos', { metodo: 'POST', cuerpo: {} }).catch(
      function (motivo: unknown) {
        return motivo;
      },
    );

    expect(error).toBeInstanceOf(ErrorApi);
    expect((error as ErrorApi).mensajes).toEqual(['Algunos productos no tienen stock suficiente']);
    expect((error as ErrorApi).datos).toEqual(cuerpo);
  });

  it('sin cuerpo JSON deja datos en null', async function () {
    fetchSimulado.mockResolvedValue(
      new Response('texto', { status: 409, headers: { 'Content-Type': 'text/plain' } }),
    );

    const error = await solicitar('/ventas/pedidos').catch(function (motivo: unknown) {
      return motivo;
    });

    expect((error as ErrorApi).datos).toBeNull();
    expect((error as ErrorApi).mensajes).toEqual([
      'La petición entra en conflicto con el estado actual',
    ]);
  });

  it('un error construido sin datos los deja en null', function () {
    expect(new ErrorApi(500, ['x']).datos).toBeNull();
  });
});
