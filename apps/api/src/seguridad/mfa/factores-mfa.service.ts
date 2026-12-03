import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type AuthenticatorTransport,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import type { RegistroTotpCuenta } from '@almacenity/tipos';
import {
  cifrarConContexto,
  descifrarConContexto,
  leerClaveMfa,
} from '../../plataforma/mfa/cifrado-secretos';
import {
  generarCodigosRecuperacion,
  hashDeCodigoRecuperacion,
} from '../../plataforma/mfa/codigos-recuperacion';
import { generarSecretoTotp, pasoDelCodigo, uriOtpauth } from '../../plataforma/mfa/totp';
import {
  MfaCuentaRepository,
  type ConIngreso,
  type Cuenta,
  type EstadoFactores,
  type PasskeyGuardada,
  type ResultadoCambio,
} from './mfa-cuenta.repository';
import { MENSAJE_CLAVE_MFA_CUENTAS_INVALIDA, MENSAJE_MFA_NO_DISPONIBLE } from './mensajes-mfa';
import {
  contextoCifradoTotp,
  EMISOR_TOTP_CUENTA,
  hashSha256,
  identificadorUsuarioWebauthnCuenta,
  NOMBRE_SERVICIO_WEBAUTHN_CUENTA,
  VARIABLE_CLAVE_MFA_CUENTAS,
} from './reglas-mfa';

export interface ContextoWebauthn {
  origen: string;
  rpId: string;
}

export interface CambioConCodigos {
  version: number;
  codigos: string[] | null;
}

export function leerClaveMfaCuentas(valor: string | undefined): Buffer | null {
  try {
    return leerClaveMfa(valor);
  } catch (error) {
    throw new Error(MENSAJE_CLAVE_MFA_CUENTAS_INVALIDA, { cause: error });
  }
}

function hashesDe(codigos: string[]): string[] {
  return codigos.map(function (codigo) {
    return hashDeCodigoRecuperacion(codigo) as string;
  });
}

function transportesDe(passkey: PasskeyGuardada): AuthenticatorTransport[] {
  return passkey.transportes as AuthenticatorTransport[];
}

@Injectable()
export class FactoresMfaService {
  private readonly clave: Buffer | null;

  constructor(
    private readonly repositorio: MfaCuentaRepository,
    configuracion: ConfigService,
  ) {
    this.clave = leerClaveMfaCuentas(configuracion.get<string>(VARIABLE_CLAVE_MFA_CUENTAS));
  }

  private exigirClave(): Buffer {
    if (!this.clave) {
      throw new ServiceUnavailableException(MENSAJE_MFA_NO_DISPONIBLE);
    }
    return this.clave;
  }

  estado(cuenta: Cuenta): Promise<EstadoFactores> {
    return this.repositorio.estado(cuenta);
  }

  async nuevoTotp(cuenta: ConIngreso, etiqueta: string): Promise<RegistroTotpCuenta | null> {
    const clave = this.exigirClave();
    const secreto = generarSecretoTotp();
    const cifrado = cifrarConContexto(
      clave,
      secreto,
      contextoCifradoTotp(cuenta.empresaId, cuenta.usuarioId),
    );
    if (!(await this.repositorio.registrarTotpPendiente(cuenta, cifrado))) {
      return null;
    }
    return { secreto, uri: uriOtpauth(etiqueta, secreto, EMISOR_TOTP_CUENTA) };
  }

  private async pasoDe(
    cuenta: Cuenta,
    codigo: string,
    confirmado: boolean,
    ahora: number,
  ): Promise<number | null> {
    const clave = this.exigirClave();
    const totp = await this.repositorio.totp(cuenta, confirmado);
    if (!totp) {
      return null;
    }
    let secreto: string;
    try {
      secreto = descifrarConContexto(
        clave,
        totp.secretoCifrado,
        contextoCifradoTotp(cuenta.empresaId, cuenta.usuarioId),
      );
    } catch {
      return null;
    }
    return pasoDelCodigo(secreto, codigo, ahora);
  }

  async confirmarTotp(
    cuenta: ConIngreso,
    codigo: string,
    conCodigos: boolean,
    ahora: number = Date.now(),
  ): Promise<CambioConCodigos | null> {
    const paso = await this.pasoDe(cuenta, codigo, false, ahora);
    if (paso === null) {
      return null;
    }
    const codigos = conCodigos ? generarCodigosRecuperacion() : null;
    const resultado = await this.repositorio.confirmarTotp(
      cuenta,
      paso,
      codigos ? hashesDe(codigos) : null,
    );
    return resultado ? { version: resultado.version, codigos } : null;
  }

  async verificarTotp(
    cuenta: ConIngreso,
    codigo: string,
    ahora: number = Date.now(),
  ): Promise<ResultadoCambio> {
    const paso = await this.pasoDe(cuenta, codigo, true, ahora);
    return paso === null ? null : this.repositorio.verificarTotp(cuenta, paso);
  }

  usarCodigo(cuenta: ConIngreso, codigo: string): Promise<ResultadoCambio> {
    const hash = hashDeCodigoRecuperacion(codigo);
    return hash ? this.repositorio.usarCodigo(cuenta, hash) : Promise.resolve(null);
  }

  async regenerarCodigos(cuenta: Cuenta): Promise<CambioConCodigos | null> {
    const codigos = generarCodigosRecuperacion();
    const resultado = await this.repositorio.regenerarCodigos(cuenta, hashesDe(codigos));
    return resultado ? { version: resultado.version, codigos } : null;
  }

  async opcionesRegistro(
    cuenta: Cuenta,
    webauthn: ContextoWebauthn,
    etiqueta: string,
    nombre: string,
  ): Promise<PublicKeyCredentialCreationOptionsJSON | null> {
    const { passkeys } = await this.repositorio.estado(cuenta);
    const opciones = await generateRegistrationOptions({
      rpName: NOMBRE_SERVICIO_WEBAUTHN_CUENTA,
      rpID: webauthn.rpId,
      userName: etiqueta,
      userDisplayName: nombre,
      userID: identificadorUsuarioWebauthnCuenta(cuenta.empresaId, cuenta.usuarioId),
      attestationType: 'none',
      excludeCredentials: passkeys.map(function (passkey) {
        return { id: passkey.credencialId, transports: transportesDe(passkey) };
      }),
      authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' },
    });
    const creado = await this.repositorio.crearDesafio(
      cuenta,
      'registro',
      hashSha256(opciones.challenge),
    );
    return creado ? opciones : null;
  }

  async registrarPasskey(
    cuenta: ConIngreso,
    webauthn: ContextoWebauthn,
    respuesta: Record<string, unknown>,
    conCodigos: boolean,
  ): Promise<CambioConCodigos | null> {
    let desafio: string | null = null;
    let verificacion: Awaited<ReturnType<typeof verifyRegistrationResponse>>;
    try {
      verificacion = await verifyRegistrationResponse({
        response: respuesta as unknown as RegistrationResponseJSON,
        expectedChallenge: function (recibido: string) {
          desafio = recibido;
          return true;
        },
        expectedOrigin: webauthn.origen,
        expectedRPID: webauthn.rpId,
        requireUserVerification: true,
      });
    } catch {
      return null;
    }
    if (!verificacion.verified || !verificacion.registrationInfo || desafio === null) {
      return null;
    }
    const credencial = verificacion.registrationInfo.credential;
    const codigos = conCodigos ? generarCodigosRecuperacion() : null;
    const resultado = await this.repositorio.registrarPasskey(
      cuenta,
      hashSha256(desafio),
      {
        credencialId: credencial.id,
        clavePublica: credencial.publicKey,
        contador: credencial.counter,
        transportes: credencial.transports ?? [],
      },
      codigos ? hashesDe(codigos) : null,
    );
    return resultado ? { version: resultado.version, codigos } : null;
  }

  async opcionesAutenticacion(
    cuenta: Cuenta,
    webauthn: ContextoWebauthn,
  ): Promise<PublicKeyCredentialRequestOptionsJSON | null> {
    const { passkeys } = await this.repositorio.estado(cuenta);
    if (passkeys.length === 0) {
      return null;
    }
    const opciones = await generateAuthenticationOptions({
      rpID: webauthn.rpId,
      userVerification: 'required',
      allowCredentials: passkeys.map(function (passkey) {
        return { id: passkey.credencialId, transports: transportesDe(passkey) };
      }),
    });
    const creado = await this.repositorio.crearDesafio(
      cuenta,
      'autenticacion',
      hashSha256(opciones.challenge),
    );
    return creado ? opciones : null;
  }

  async verificarPasskey(
    cuenta: ConIngreso,
    webauthn: ContextoWebauthn,
    respuesta: Record<string, unknown>,
  ): Promise<ResultadoCambio> {
    const { passkeys } = await this.repositorio.estado(cuenta);
    const passkey = passkeys.find(function (candidata) {
      return typeof respuesta.id === 'string' && candidata.credencialId === respuesta.id;
    });
    if (!passkey) {
      return null;
    }
    let desafio: string | null = null;
    let verificacion: Awaited<ReturnType<typeof verifyAuthenticationResponse>>;
    try {
      verificacion = await verifyAuthenticationResponse({
        response: respuesta as unknown as AuthenticationResponseJSON,
        expectedChallenge: function (recibido: string) {
          desafio = recibido;
          return true;
        },
        expectedOrigin: webauthn.origen,
        expectedRPID: webauthn.rpId,
        credential: {
          id: passkey.credencialId,
          publicKey: passkey.clavePublica as Uint8Array<ArrayBuffer>,
          counter: passkey.contador,
          transports: transportesDe(passkey),
        },
        requireUserVerification: true,
      });
    } catch {
      return null;
    }
    if (!verificacion.verified || desafio === null) {
      return null;
    }
    return this.repositorio.verificarPasskey(
      cuenta,
      hashSha256(desafio),
      passkey.id,
      verificacion.authenticationInfo.newCounter,
    );
  }
}
