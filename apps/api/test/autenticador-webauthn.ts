import { createHash, generateKeyPairSync, randomBytes, sign, type KeyObject } from 'node:crypto';

type ValorCbor = number | string | Buffer | ValorCbor[] | Map<ValorCbor, ValorCbor>;

function cabeceraCbor(tipo: number, longitud: number): Buffer {
  if (longitud < 24) {
    return Buffer.from([(tipo << 5) | longitud]);
  }
  if (longitud < 0x100) {
    return Buffer.from([(tipo << 5) | 24, longitud]);
  }
  const bytes = Buffer.alloc(3);
  bytes[0] = (tipo << 5) | 25;
  bytes.writeUInt16BE(longitud, 1);
  return bytes;
}

export function codificarCbor(valor: ValorCbor): Buffer {
  if (typeof valor === 'number') {
    return valor >= 0 ? cabeceraCbor(0, valor) : cabeceraCbor(1, -1 - valor);
  }
  if (typeof valor === 'string') {
    const texto = Buffer.from(valor, 'utf8');
    return Buffer.concat([cabeceraCbor(3, texto.length), texto]);
  }
  if (Buffer.isBuffer(valor)) {
    return Buffer.concat([cabeceraCbor(2, valor.length), valor]);
  }
  if (Array.isArray(valor)) {
    return Buffer.concat([cabeceraCbor(4, valor.length), ...valor.map(codificarCbor)]);
  }
  const partes: Buffer[] = [cabeceraCbor(5, valor.size)];
  valor.forEach(function (contenido, clave) {
    partes.push(codificarCbor(clave), codificarCbor(contenido));
  });
  return Buffer.concat(partes);
}

function base64url(datos: Buffer): string {
  return datos.toString('base64url');
}

function sha256(datos: Buffer | string): Buffer {
  return createHash('sha256').update(datos).digest();
}

export interface OpcionesDesafio {
  challenge: string;
  rp?: { id: string };
  rpId?: string;
  allowCredentials?: { id: string }[];
  excludeCredentials?: { id: string }[];
}

export interface AjustesFirma {
  origen?: string;
  rpId?: string;
  contador?: number;
  verificacionUsuario?: boolean;
  desafio?: string;
}

export class AutenticadorWebauthn {
  readonly credencialId: Buffer;
  readonly privada: KeyObject;
  readonly clavePublicaCose: Buffer;
  contador = 0;

  constructor(
    private readonly origen: string,
    private readonly rpId: string,
  ) {
    this.credencialId = randomBytes(32);
    const par = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    this.privada = par.privateKey;
    const jwk = par.publicKey.export({ format: 'jwk' });
    this.clavePublicaCose = codificarCbor(
      new Map<ValorCbor, ValorCbor>([
        [1, 2],
        [3, -7],
        [-1, 1],
        [-2, Buffer.from(jwk.x as string, 'base64url')],
        [-3, Buffer.from(jwk.y as string, 'base64url')],
      ]),
    );
  }

  get id(): string {
    return base64url(this.credencialId);
  }

  private clientData(tipo: string, desafio: string, origen: string): Buffer {
    return Buffer.from(
      JSON.stringify({ type: tipo, challenge: desafio, origin: origen, crossOrigin: false }),
      'utf8',
    );
  }

  private datosAutenticador(
    rpId: string,
    banderas: number,
    contador: number,
    adicional: Buffer,
  ): Buffer {
    const cuenta = Buffer.alloc(4);
    cuenta.writeUInt32BE(contador, 0);
    return Buffer.concat([sha256(rpId), Buffer.from([banderas]), cuenta, adicional]);
  }

  registro(opciones: OpcionesDesafio, ajustes: AjustesFirma = {}): Record<string, unknown> {
    const contador = ajustes.contador ?? this.contador;
    const verificado = ajustes.verificacionUsuario ?? true;
    const longitud = Buffer.alloc(2);
    longitud.writeUInt16BE(this.credencialId.length, 0);
    const credencial = Buffer.concat([
      Buffer.alloc(16),
      longitud,
      this.credencialId,
      this.clavePublicaCose,
    ]);
    const datos = this.datosAutenticador(
      ajustes.rpId ?? this.rpId,
      0x41 | (verificado ? 0x04 : 0),
      contador,
      credencial,
    );
    const objeto = codificarCbor(
      new Map<ValorCbor, ValorCbor>([
        ['fmt', 'none'],
        ['attStmt', new Map()],
        ['authData', datos],
      ]),
    );
    const cliente = this.clientData(
      'webauthn.create',
      ajustes.desafio ?? opciones.challenge,
      ajustes.origen ?? this.origen,
    );
    return {
      id: this.id,
      rawId: this.id,
      type: 'public-key',
      response: {
        clientDataJSON: base64url(cliente),
        attestationObject: base64url(objeto),
        transports: ['internal'],
      },
      clientExtensionResults: {},
    };
  }

  autenticacion(opciones: OpcionesDesafio, ajustes: AjustesFirma = {}): Record<string, unknown> {
    const contador = ajustes.contador ?? this.contador + 1;
    const verificado = ajustes.verificacionUsuario ?? true;
    const datos = this.datosAutenticador(
      ajustes.rpId ?? this.rpId,
      0x01 | (verificado ? 0x04 : 0),
      contador,
      Buffer.alloc(0),
    );
    const cliente = this.clientData(
      'webauthn.get',
      ajustes.desafio ?? opciones.challenge,
      ajustes.origen ?? this.origen,
    );
    const firma = sign('sha256', Buffer.concat([datos, sha256(cliente)]), this.privada);
    if (ajustes.contador === undefined) {
      this.contador = contador;
    }
    return {
      id: this.id,
      rawId: this.id,
      type: 'public-key',
      response: {
        clientDataJSON: base64url(cliente),
        authenticatorData: base64url(datos),
        signature: base64url(firma),
      },
      clientExtensionResults: {},
    };
  }
}
