import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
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
import { createHash } from 'node:crypto';
import { AutenticacionPlataformaRepository } from '../autenticacion/autenticacion-plataforma.repository';
import {
  MENSAJE_MFA_YA_COMPLETO,
  MENSAJE_PASSKEY_INVALIDA,
  MENSAJE_PASSKEY_NO_PERMITIDA,
  MENSAJE_SESION_PLATAFORMA_INVALIDA,
} from '../autenticacion/mensajes-plataforma';
import { OrigenPlataformaService } from '../autenticacion/origen-plataforma.service';
import type { SesionPlataformaActual } from '../autenticacion/solicitud-plataforma';
import { disponible } from '../disponibilidad';
import {
  generarIdentificadorSesion,
  hashDeIdentificadorSesion,
} from '../sesiones/sesiones-plataforma.service';
import { generarCodigosRecuperacion } from './codigos-recuperacion';
import { hashesDe, type SesionRotada } from './mfa-plataforma.service';
import {
  WebauthnPlataformaRepository,
  type PasskeyGuardada,
} from './webauthn-plataforma.repository';

export const NOMBRE_SERVICIO_WEBAUTHN = 'Almacenity plataforma';

export interface RegistroPasskey {
  codigosRecuperacion: string[] | null;
  sesionNueva: SesionRotada | null;
}

export function hashDeDesafio(desafio: string): string {
  return createHash('sha256').update(desafio, 'utf8').digest('hex');
}

export function identificadorUsuarioWebauthn(operadorId: number): Uint8Array {
  return new TextEncoder().encode(`operador-plataforma:${operadorId}`);
}

function passkeyInvalida(): BadRequestException {
  return new BadRequestException(MENSAJE_PASSKEY_INVALIDA);
}

function transportesDe(passkey: PasskeyGuardada): AuthenticatorTransport[] {
  return passkey.transportes as AuthenticatorTransport[];
}

@Injectable()
export class PasskeysPlataformaService {
  constructor(
    private readonly repositorio: WebauthnPlataformaRepository,
    private readonly operadores: AutenticacionPlataformaRepository,
    private readonly origenes: OrigenPlataformaService,
  ) {}

  private async passkeys(hashSesion: string): Promise<PasskeyGuardada[]> {
    const repositorio = this.repositorio;
    return disponible(function () {
      return repositorio.passkeys(hashSesion);
    });
  }

  private async guardarDesafio(
    hashSesion: string,
    tipo: 'registro' | 'autenticacion',
    desafio: string,
  ): Promise<void> {
    const repositorio = this.repositorio;
    const creado = await disponible(function () {
      return repositorio.crearDesafio(hashSesion, tipo, hashDeDesafio(desafio));
    });
    if (!creado) {
      throw new ConflictException(MENSAJE_PASSKEY_NO_PERMITIDA);
    }
  }

  async opcionesRegistro(
    sesion: SesionPlataformaActual,
  ): Promise<PublicKeyCredentialCreationOptionsJSON> {
    const origen = this.origenes.exigir();
    const operadores = this.operadores;
    const operador = await disponible(function () {
      return operadores.buscarResumen(sesion.operadorId);
    });
    if (!operador) {
      throw new UnauthorizedException(MENSAJE_SESION_PLATAFORMA_INVALIDA);
    }
    const hashSesion = hashDeIdentificadorSesion(sesion.identificador);
    const existentes = await this.passkeys(hashSesion);
    const opciones = await generateRegistrationOptions({
      rpName: NOMBRE_SERVICIO_WEBAUTHN,
      rpID: origen.host,
      userName: operador.correo,
      userDisplayName: operador.nombre,
      userID: identificadorUsuarioWebauthn(sesion.operadorId) as Uint8Array<ArrayBuffer>,
      attestationType: 'none',
      excludeCredentials: existentes.map(function (passkey) {
        return { id: passkey.credencialId, transports: transportesDe(passkey) };
      }),
      authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' },
    });
    await this.guardarDesafio(hashSesion, 'registro', opciones.challenge);
    return opciones;
  }

  async registrar(
    sesion: SesionPlataformaActual,
    respuesta: Record<string, unknown>,
  ): Promise<RegistroPasskey> {
    const origen = this.origenes.exigir();
    let desafio: string | null = null;
    let verificacion: Awaited<ReturnType<typeof verifyRegistrationResponse>>;
    try {
      verificacion = await verifyRegistrationResponse({
        response: respuesta as unknown as RegistrationResponseJSON,
        expectedChallenge: function (recibido: string) {
          desafio = recibido;
          return true;
        },
        expectedOrigin: origen.origen,
        expectedRPID: origen.host,
        requireUserVerification: true,
      });
    } catch {
      throw passkeyInvalida();
    }
    if (!verificacion.verified || !verificacion.registrationInfo || desafio === null) {
      throw passkeyInvalida();
    }
    const credencial = verificacion.registrationInfo.credential;
    const hashDesafio = hashDeDesafio(desafio);
    const codigos = generarCodigosRecuperacion();
    const nuevo = generarIdentificadorSesion();
    const repositorio = this.repositorio;
    const resultado = await disponible(function () {
      return repositorio.registrar(
        hashDeIdentificadorSesion(sesion.identificador),
        hashDeIdentificadorSesion(nuevo),
        hashDesafio,
        {
          credencialId: credencial.id,
          clavePublica: credencial.publicKey,
          contador: credencial.counter,
          transportes: credencial.transports ?? [],
        },
        hashesDe(codigos),
      );
    });
    if (!resultado) {
      throw passkeyInvalida();
    }
    if (resultado === 'agregada') {
      return { codigosRecuperacion: null, sesionNueva: null };
    }
    return {
      codigosRecuperacion: codigos,
      sesionNueva: { identificador: nuevo, venceEn: sesion.venceEn },
    };
  }

  async opcionesVerificacion(
    sesion: SesionPlataformaActual,
  ): Promise<PublicKeyCredentialRequestOptionsJSON> {
    if (sesion.mfaCompletado) {
      throw new ConflictException(MENSAJE_MFA_YA_COMPLETO);
    }
    const opciones = await this.opcionesAutenticacion(sesion);
    await this.guardarDesafio(
      hashDeIdentificadorSesion(sesion.identificador),
      'autenticacion',
      opciones.challenge,
    );
    return opciones;
  }

  async opcionesReautenticacion(
    sesion: SesionPlataformaActual,
  ): Promise<PublicKeyCredentialRequestOptionsJSON> {
    const opciones = await this.opcionesAutenticacion(sesion);
    const repositorio = this.repositorio;
    const creado = await disponible(function () {
      return repositorio.crearDesafioReautenticacion(
        hashDeIdentificadorSesion(sesion.identificador),
        hashDeDesafio(opciones.challenge),
      );
    });
    if (!creado) {
      throw new ConflictException(MENSAJE_PASSKEY_NO_PERMITIDA);
    }
    return opciones;
  }

  private async opcionesAutenticacion(
    sesion: SesionPlataformaActual,
  ): Promise<PublicKeyCredentialRequestOptionsJSON> {
    const origen = this.origenes.exigir();
    const existentes = await this.passkeys(hashDeIdentificadorSesion(sesion.identificador));
    if (existentes.length === 0) {
      throw new ConflictException(MENSAJE_PASSKEY_NO_PERMITIDA);
    }
    return generateAuthenticationOptions({
      rpID: origen.host,
      userVerification: 'required',
      allowCredentials: existentes.map(function (passkey) {
        return { id: passkey.credencialId, transports: transportesDe(passkey) };
      }),
    });
  }

  async verificar(
    sesion: SesionPlataformaActual,
    respuesta: Record<string, unknown>,
  ): Promise<SesionRotada> {
    if (sesion.mfaCompletado) {
      throw new ConflictException(MENSAJE_MFA_YA_COMPLETO);
    }
    const comprobada = await this.comprobar(sesion, respuesta);
    const nuevo = generarIdentificadorSesion();
    const repositorio = this.repositorio;
    const verificado = await disponible(function () {
      return repositorio.verificar(
        hashDeIdentificadorSesion(sesion.identificador),
        hashDeIdentificadorSesion(nuevo),
        comprobada.hashDesafio,
        comprobada.credencialId,
        comprobada.contador,
      );
    });
    if (!verificado) {
      throw passkeyInvalida();
    }
    return { identificador: nuevo, venceEn: sesion.venceEn };
  }

  async reautenticar(
    sesion: SesionPlataformaActual,
    respuesta: Record<string, unknown>,
  ): Promise<void> {
    const comprobada = await this.comprobar(sesion, respuesta);
    const repositorio = this.repositorio;
    const reautenticada = await disponible(function () {
      return repositorio.reautenticar(
        hashDeIdentificadorSesion(sesion.identificador),
        comprobada.hashDesafio,
        comprobada.credencialId,
        comprobada.contador,
      );
    });
    if (!reautenticada) {
      throw passkeyInvalida();
    }
  }

  private async comprobar(
    sesion: SesionPlataformaActual,
    respuesta: Record<string, unknown>,
  ): Promise<{ hashDesafio: string; credencialId: string; contador: number }> {
    const origen = this.origenes.exigir();
    const existentes = await this.passkeys(hashDeIdentificadorSesion(sesion.identificador));
    const passkey = existentes.find(function (candidata) {
      return typeof respuesta.id === 'string' && candidata.credencialId === respuesta.id;
    });
    if (!passkey) {
      throw passkeyInvalida();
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
        expectedOrigin: origen.origen,
        expectedRPID: origen.host,
        credential: {
          id: passkey.credencialId,
          publicKey: passkey.clavePublica as Uint8Array<ArrayBuffer>,
          counter: passkey.contador,
          transports: transportesDe(passkey),
        },
        requireUserVerification: true,
      });
    } catch {
      throw passkeyInvalida();
    }
    if (!verificacion.verified || desafio === null) {
      throw passkeyInvalida();
    }
    return {
      hashDesafio: hashDeDesafio(desafio),
      credencialId: passkey.credencialId,
      contador: verificacion.authenticationInfo.newCounter,
    };
  }
}
