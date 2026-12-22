import { Logger, ServiceUnavailableException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import {
  CLIENTE_GOOGLE_PRUEBA,
  GoogleSimulado,
  SECRETO_GOOGLE_PRUEBA,
  type OpcionesAutorizacion,
} from '../../../test/google-simulado';
import type { OrigenCentralService } from '../sesiones/origen-central.service';
import { ProveedorGoogleService } from './proveedor-google.service';
import { generarSecretosIntento, nonceDe } from './reglas-google';

const ORIGEN = 'https://app.almacenity.com';
const VARIABLES: Record<string, string> = {
  GOOGLE_CLIENTE_ID: CLIENTE_GOOGLE_PRUEBA,
  GOOGLE_CLIENTE_SECRETO: SECRETO_GOOGLE_PRUEBA,
  GOOGLE_RETORNO: `${ORIGEN}/api/seguridad/google/retorno`,
};

describe('ProveedorGoogleService', function () {
  let google: GoogleSimulado;
  let avisos: jest.SpyInstance;

  beforeAll(function () {
    google = new GoogleSimulado();
  });

  beforeEach(function () {
    google.caido = false;
    avisos = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  });

  afterEach(function () {
    jest.restoreAllMocks();
  });

  function crear(cambios: Record<string, string | undefined> = {}): ProveedorGoogleService {
    const valores: Record<string, string | undefined> = { ...VARIABLES, ...cambios };
    return new ProveedorGoogleService(
      {
        get: function (nombre: string) {
          return valores[nombre];
        },
      } as unknown as ConfigService,
      { origen: { origen: ORIGEN, seguro: true } } as unknown as OrigenCentralService,
      google.buscar,
    );
  }

  async function ida(opciones: OpcionesAutorizacion = {}) {
    const proveedor = crear();
    const secretos = generarSecretosIntento(4);
    const url = await proveedor.urlDeAutorizacion(secretos);
    const consulta = google.autorizar(url, 'sujeto-1', opciones);
    return { proveedor, secretos, url, consulta: new URLSearchParams(consulta) };
  }

  it('sin configurar queda desactivado en silencio y mal configurado avisa sin mostrar valores', async function () {
    const vacio = crear({
      GOOGLE_CLIENTE_ID: '',
      GOOGLE_CLIENTE_SECRETO: undefined,
      GOOGLE_RETORNO: '',
    });
    expect(vacio.disponible()).toBe(false);
    expect(avisos).not.toHaveBeenCalled();
    const roto = crear({ GOOGLE_RETORNO: 'https://otro.com/retorno' });
    expect(roto.disponible()).toBe(false);
    expect(JSON.stringify(avisos.mock.calls)).not.toContain(SECRETO_GOOGLE_PRUEBA);
    await expect(roto.urlDeAutorizacion(generarSecretosIntento(4))).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('pide el código con state, nonce, PKCE S256 y el retorno configurado, sin acceso sin conexión', async function () {
    const { url, secretos } = await ida();
    const direccion = new URL(url);
    expect(direccion.origin + direccion.pathname).toBe(
      'https://accounts.google.com/o/oauth2/v2/auth',
    );
    const parametros = Object.fromEntries(direccion.searchParams);
    expect(parametros).toMatchObject({
      response_type: 'code',
      client_id: CLIENTE_GOOGLE_PRUEBA,
      redirect_uri: VARIABLES.GOOGLE_RETORNO,
      scope: 'openid email',
      state: secretos.estado,
      nonce: nonceDe(secretos.navegador),
      code_challenge_method: 'S256',
    });
    expect(parametros.access_type).toBeUndefined();
    expect(url).not.toContain(SECRETO_GOOGLE_PRUEBA);
    expect(url).not.toContain(secretos.navegador);
  });

  it('devuelve solo el sub de un token de identidad válido y el código no se repite', async function () {
    const { proveedor, consulta, secretos } = await ida();
    await expect(proveedor.sujetoDe(consulta, secretos)).resolves.toBe('sujeto-1');
    await expect(proveedor.sujetoDe(consulta, secretos)).resolves.toBeNull();
  });

  it('devuelve el correo únicamente como verificado si Google confirma email_verified', async function () {
    const verificada = await ida({
      declaraciones: { email: 'julian@ejemplo.test', email_verified: true },
    });
    await expect(
      verificada.proveedor.identidadDe(verificada.consulta, verificada.secretos),
    ).resolves.toEqual({
      sujeto: 'sujeto-1',
      correo: 'julian@ejemplo.test',
      correoVerificado: true,
    });

    const noVerificada = await ida({
      declaraciones: { email: 'julian@ejemplo.test', email_verified: false },
    });
    await expect(
      noVerificada.proveedor.identidadDe(noVerificada.consulta, noVerificada.secretos),
    ).resolves.toMatchObject({ correoVerificado: false });
  });

  const pasado = Math.floor(Date.now() / 1000) - 7200;
  it.each<[string, OpcionesAutorizacion]>([
    ['firma de otra clave', { claveAjena: true }],
    ['sin firma', { algoritmo: 'none' }],
    ['algoritmo simétrico', { algoritmo: 'HS256' }],
    ['iss', { declaraciones: { iss: 'https://accounts.google.com.ejemplo.com' } }],
    ['aud', { declaraciones: { aud: 'otro.apps.googleusercontent.com' } }],
    [
      'azp',
      {
        declaraciones: {
          aud: [CLIENTE_GOOGLE_PRUEBA, 'otro.apps.googleusercontent.com'],
          azp: 'otro.apps.googleusercontent.com',
        },
      },
    ],
    ['exp', { declaraciones: { iat: pasado, exp: pasado + 60 } }],
    ['nonce', { declaraciones: { nonce: 'otro' } }],
    ['nonce ausente', { declaraciones: { nonce: undefined } }],
    ['sub ausente', { declaraciones: { sub: undefined } }],
    ['sub demasiado largo', { declaraciones: { sub: 's'.repeat(256) } }],
    ['sin token de identidad', { sinIdToken: true }],
  ])('rechaza un token con %s incorrecto', async function (_caso, opciones) {
    const { proveedor, consulta, secretos } = await ida(opciones);
    await expect(proveedor.sujetoDe(consulta, secretos)).resolves.toBeNull();
    for (const emitido of google.tokensEmitidos) {
      expect(JSON.stringify(avisos.mock.calls)).not.toContain(emitido);
    }
  });

  it('rechaza otro state, otro navegador y parámetros repetidos', async function () {
    const otro = generarSecretosIntento(4);
    const uno = await ida();
    await expect(
      uno.proveedor.sujetoDe(uno.consulta, { ...uno.secretos, estado: otro.estado }),
    ).resolves.toBeNull();
    await expect(
      uno.proveedor.sujetoDe(uno.consulta, { ...uno.secretos, navegador: otro.navegador }),
    ).resolves.toBeNull();
    const repetida = new URLSearchParams(uno.consulta);
    repetida.append('code', 'otro');
    await expect(uno.proveedor.sujetoDe(repetida, uno.secretos)).resolves.toBeNull();
  });

  it('si Google no responde falla con 503 y se recupera después', async function () {
    const proveedor = crear();
    google.caido = true;
    await expect(proveedor.urlDeAutorizacion(generarSecretosIntento(4))).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    google.caido = false;
    await expect(proveedor.urlDeAutorizacion(generarSecretosIntento(4))).resolves.toContain(
      'https://',
    );
  });
});
