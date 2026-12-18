import {
  createHash,
  createSign,
  generateKeyPairSync,
  randomBytes,
  type KeyObject,
} from 'node:crypto';

export const CLIENTE_GOOGLE_PRUEBA = 'cliente-de-prueba.apps.googleusercontent.com';
export const SECRETO_GOOGLE_PRUEBA = 'secreto-ficticio-de-prueba';
const EMISOR = 'https://accounts.google.com';
const TOKENS = 'https://oauth2.googleapis.com/token';
const CLAVES = 'https://www.googleapis.com/oauth2/v3/certs';

export type Declaraciones = Record<string, unknown>;

export interface OpcionesAutorizacion {
  declaraciones?: Declaraciones;
  claveAjena?: boolean;
  algoritmo?: 'none' | 'HS256';
  sinIdToken?: boolean;
}

interface Emitido {
  reto: string;
  retorno: string;
  declaraciones: Declaraciones;
  opciones: OpcionesAutorizacion;
}

function base64(valor: unknown): string {
  return Buffer.from(JSON.stringify(valor)).toString('base64url');
}

function json(cuerpo: unknown, estado = 200): Response {
  return new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: { 'content-type': 'application/json' },
  });
}

export class GoogleSimulado {
  readonly propia = generateKeyPairSync('rsa', { modulusLength: 2048 });
  readonly ajena = generateKeyPairSync('rsa', { modulusLength: 2048 });
  readonly codigos = new Map<string, Emitido>();
  readonly tokensEmitidos: string[] = [];
  canjes = 0;
  caido = false;

  readonly buscar: (direccion: string, opciones: { body?: unknown }) => Promise<Response>;

  constructor() {
    this.buscar = this.responder.bind(this);
  }

  private async responder(direccion: string, opciones: { body?: unknown }): Promise<Response> {
    if (this.caido) {
      throw new Error('sin red');
    }
    if (direccion === `${EMISOR}/.well-known/openid-configuration`) {
      return json({
        issuer: EMISOR,
        authorization_endpoint: `${EMISOR}/o/oauth2/v2/auth`,
        token_endpoint: TOKENS,
        jwks_uri: CLAVES,
        response_types_supported: ['code'],
        subject_types_supported: ['public'],
        id_token_signing_alg_values_supported: ['RS256'],
        code_challenge_methods_supported: ['plain', 'S256'],
      });
    }
    if (direccion === CLAVES) {
      return json({
        keys: [
          {
            ...this.propia.publicKey.export({ format: 'jwk' }),
            kid: 'propia',
            alg: 'RS256',
            use: 'sig',
          },
        ],
      });
    }
    if (direccion === TOKENS) {
      return Promise.resolve(this.canjear(new URLSearchParams(String(opciones.body))));
    }
    throw new Error(`Dirección inesperada: ${direccion}`);
  }

  private firmar(declaraciones: Declaraciones, opciones: OpcionesAutorizacion): string {
    const alg = opciones.algoritmo ?? 'RS256';
    const contenido = `${base64({ alg, kid: 'propia', typ: 'JWT' })}.${base64(declaraciones)}`;
    if (alg !== 'RS256') {
      return `${contenido}.${alg === 'none' ? '' : base64('firma')}`;
    }
    const clave: KeyObject = (opciones.claveAjena ? this.ajena : this.propia).privateKey;
    return `${contenido}.${createSign('RSA-SHA256').update(contenido).sign(clave, 'base64url')}`;
  }

  private canjear(parametros: URLSearchParams): Response {
    this.canjes += 1;
    const codigo = parametros.get('code') ?? '';
    const emitido = this.codigos.get(codigo);
    const reto = createHash('sha256')
      .update(parametros.get('code_verifier') ?? '')
      .digest('base64url');
    if (
      !emitido ||
      emitido.reto !== reto ||
      emitido.retorno !== parametros.get('redirect_uri') ||
      parametros.get('client_id') !== CLIENTE_GOOGLE_PRUEBA ||
      parametros.get('client_secret') !== SECRETO_GOOGLE_PRUEBA ||
      parametros.get('grant_type') !== 'authorization_code'
    ) {
      return json({ error: 'invalid_grant' }, 400);
    }
    this.codigos.delete(codigo);
    const acceso = `acceso-${randomBytes(12).toString('hex')}`;
    const idToken = this.firmar(emitido.declaraciones, emitido.opciones);
    this.tokensEmitidos.push(acceso, idToken);
    return json({
      access_token: acceso,
      token_type: 'Bearer',
      expires_in: 3599,
      scope: 'openid email',
      ...(emitido.opciones.sinIdToken ? {} : { id_token: idToken }),
    });
  }

  autorizar(url: string, sub: string, opciones: OpcionesAutorizacion = {}): string {
    const pedido = new URL(url).searchParams;
    const codigo = `codigo-${randomBytes(12).toString('hex')}`;
    const ahora = Math.floor(Date.now() / 1000);
    this.codigos.set(codigo, {
      reto: pedido.get('code_challenge') ?? '',
      retorno: pedido.get('redirect_uri') ?? '',
      opciones,
      declaraciones: {
        iss: EMISOR,
        aud: CLIENTE_GOOGLE_PRUEBA,
        sub,
        iat: ahora,
        exp: ahora + 3600,
        nonce: pedido.get('nonce'),
        email: `${sub}@google.prueba`,
        email_verified: true,
        ...opciones.declaraciones,
      },
    });
    return new URLSearchParams({
      state: pedido.get('state') ?? '',
      code: codigo,
      scope: 'openid email',
      authuser: '0',
    }).toString();
  }
}
