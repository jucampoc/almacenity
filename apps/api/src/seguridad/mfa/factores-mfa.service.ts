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
import { generarCodigoRecuperacion } from '../../plataforma/mfa/codigos-recuperacion';
import { generarSecretoTotp, pasoDelCodigo, uriOtpauth } from '../../plataforma/mfa/totp';
import { TareasCuentasService } from '../cuentas/tareas-cuentas';
import { EnvioEnlacesService } from '../enlaces/envio-enlaces.service';
import type { AvisoCuenta } from '../enlaces/mensajes-enlaces';
import { normalizarCorreoCuenta } from '../enlaces/vigencias-enlaces';
import type { Transaccion } from '../seguridad.repository';
import {
  buscarCodigoGuardado,
  hashearCodigoGuardado,
  prepararCodigosGuardados,
} from './codigos-guardados';
import {
  CodigoNoCanjeado,
  CodigoYaUsado,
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

export interface CodigoReconocido {
  id: number;
  reemplazo: string;
  hashReemplazo: string;
}

export type AvisoCodigos = Extract<
  AvisoCuenta,
  'codigo_recuperacion_usado' | 'codigos_recuperacion_regenerados'
>;

export function leerClaveMfaCuentas(valor: string | undefined): Buffer | null {
  try {
    return leerClaveMfa(valor);
  } catch (error) {
    throw new Error(MENSAJE_CLAVE_MFA_CUENTAS_INVALIDA, { cause: error });
  }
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
    private readonly envio: EnvioEnlacesService,
    private readonly tareas: TareasCuentasService,
  ) {
    this.clave = leerClaveMfaCuentas(configuracion.get<string>(VARIABLE_CLAVE_MFA_CUENTAS));
  }

  exigirClave(): Buffer {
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
    const preparados = conCodigos ? await prepararCodigosGuardados() : null;
    const resultado = await this.repositorio.confirmarTotp(
      cuenta,
      paso,
      preparados?.hashes ?? null,
    );
    return resultado ? { version: resultado.version, codigos: preparados?.codigos ?? null } : null;
  }

  async verificarTotp(
    cuenta: ConIngreso,
    codigo: string,
    ahora: number = Date.now(),
  ): Promise<ResultadoCambio> {
    const paso = await this.pasoDe(cuenta, codigo, true, ahora);
    return paso === null ? null : this.repositorio.verificarTotp(cuenta, paso);
  }

  async reconocerCodigo(cuenta: Cuenta, codigo: string): Promise<CodigoReconocido | null> {
    const { codigos, deshabilitados } = await this.repositorio.codigosVigentes(cuenta);
    const id = await buscarCodigoGuardado(codigo, codigos);
    if (id === null || deshabilitados) {
      await this.repositorio.registrarFalloCodigo(cuenta);
      return null;
    }
    const reemplazo = generarCodigoRecuperacion();
    return { id, reemplazo, hashReemplazo: await hashearCodigoGuardado(reemplazo) };
  }

  async canjearCodigo<T>(
    cuenta: ConIngreso,
    codigo: CodigoReconocido,
    operacion: (tx: Transaccion, version: number) => Promise<T>,
  ): Promise<{ resultado: T } | null> {
    const repositorio = this.repositorio;
    try {
      const { correo, resultado } = await repositorio.enTransaccion(
        cuenta.empresaId,
        async function (tx) {
          const canje = await repositorio.canjearCodigo(
            tx,
            cuenta,
            codigo.id,
            codigo.hashReemplazo,
          );
          return { correo: canje.correo, resultado: await operacion(tx, canje.version) };
        },
      );
      this.avisar('codigo_recuperacion_usado', correo);
      return { resultado };
    } catch (error) {
      if (error instanceof CodigoYaUsado) {
        await repositorio.registrarFalloCodigo(cuenta);
      }
      if (error instanceof CodigoNoCanjeado) {
        return null;
      }
      throw error;
    }
  }

  avisar(aviso: AvisoCodigos, correo: string | null): void {
    if (correo === null) {
      return;
    }
    const envio = this.envio;
    this.tareas.lanzar('aviso de códigos de recuperación', function () {
      return envio.avisar(aviso, normalizarCorreoCuenta(correo));
    });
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
    const preparados = conCodigos ? await prepararCodigosGuardados() : null;
    const resultado = await this.repositorio.registrarPasskey(
      cuenta,
      hashSha256(desafio),
      {
        credencialId: credencial.id,
        clavePublica: credencial.publicKey,
        contador: credencial.counter,
        transportes: credencial.transports ?? [],
      },
      preparados?.hashes ?? null,
    );
    return resultado ? { version: resultado.version, codigos: preparados?.codigos ?? null } : null;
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
