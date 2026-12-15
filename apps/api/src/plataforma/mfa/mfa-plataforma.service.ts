import {
  BadRequestException,
  ConflictException,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AutenticacionPlataformaRepository } from '../autenticacion/autenticacion-plataforma.repository';
import {
  MENSAJE_CODIGO_MFA_INVALIDO,
  MENSAJE_MFA_YA_COMPLETO,
  MENSAJE_PLATAFORMA_NO_DISPONIBLE,
  MENSAJE_SESION_PLATAFORMA_INVALIDA,
  MENSAJE_SIN_FACTOR_CONFIRMADO,
  MENSAJE_TOTP_YA_CONFIRMADO,
} from '../autenticacion/mensajes-plataforma';
import { VARIABLE_ORIGEN_PLATAFORMA } from '../autenticacion/origen-plataforma';
import type { SesionPlataformaActual } from '../autenticacion/solicitud-plataforma';
import { disponible } from '../disponibilidad';
import {
  generarIdentificadorSesion,
  hashDeIdentificadorSesion,
} from '../sesiones/sesiones-plataforma.service';
import {
  cifrarSecreto,
  descifrarSecreto,
  leerClaveMfa,
  MENSAJE_CLAVE_MFA_REQUERIDA,
  VARIABLE_CLAVE_MFA,
} from './cifrado-secretos';
import { generarCodigosRecuperacion, hashDeCodigoRecuperacion } from './codigos-recuperacion';
import { MfaPlataformaRepository } from './mfa-plataforma.repository';
import { generarSecretoTotp, pasoDelCodigo, uriOtpauth } from './totp';

export type EstadoTotp = 'confirmado' | 'pendiente' | 'sin_registrar';

export interface EstadoMfaPlataforma {
  mfaCompletado: boolean;
  totp: EstadoTotp;
  codigosRecuperacionDisponibles: number;
  passkeys: number;
}

export interface RegistroTotp {
  secreto: string;
  uri: string;
}

export interface SesionRotada {
  identificador: string;
  venceEn: Date;
}

export interface ConfirmacionTotp {
  codigosRecuperacion: string[];
  sesionNueva: SesionRotada | null;
}

function codigoInvalido(): BadRequestException {
  return new BadRequestException(MENSAJE_CODIGO_MFA_INVALIDO);
}

export function hashesDe(codigos: string[]): string[] {
  return codigos.map(function (codigo) {
    return hashDeCodigoRecuperacion(codigo) as string;
  });
}

@Injectable()
export class MfaPlataformaService {
  private readonly clave: Buffer | null;

  constructor(
    private readonly repositorio: MfaPlataformaRepository,
    private readonly operadores: AutenticacionPlataformaRepository,
    configuracion: ConfigService,
  ) {
    this.clave = leerClaveMfa(configuracion.get<string>(VARIABLE_CLAVE_MFA));
    if (
      !this.clave &&
      configuracion.get<string>('NODE_ENV') === 'production' &&
      configuracion.get<string>(VARIABLE_ORIGEN_PLATAFORMA)
    ) {
      throw new Error(MENSAJE_CLAVE_MFA_REQUERIDA);
    }
  }

  private exigirClave(): Buffer {
    if (!this.clave) {
      throw new ServiceUnavailableException(MENSAJE_PLATAFORMA_NO_DISPONIBLE);
    }
    return this.clave;
  }

  async estado(sesion: SesionPlataformaActual): Promise<EstadoMfaPlataforma> {
    const repositorio = this.repositorio;
    const hash = hashDeIdentificadorSesion(sesion.identificador);
    const estado = await disponible(function () {
      return repositorio.estado(hash);
    });
    if (!estado) {
      throw new UnauthorizedException(MENSAJE_SESION_PLATAFORMA_INVALIDA);
    }
    let totp: EstadoTotp = 'sin_registrar';
    if (estado.totpConfirmado) {
      totp = 'confirmado';
    } else if (estado.totpPendiente) {
      totp = 'pendiente';
    }
    return {
      mfaCompletado: estado.mfaCompletado,
      totp,
      codigosRecuperacionDisponibles: estado.codigosDisponibles,
      passkeys: estado.passkeys,
    };
  }

  async registrarTotp(sesion: SesionPlataformaActual): Promise<RegistroTotp> {
    const clave = this.exigirClave();
    const operadores = this.operadores;
    const repositorio = this.repositorio;
    const operador = await disponible(function () {
      return operadores.buscarResumen(sesion.operadorId);
    });
    if (!operador) {
      throw new UnauthorizedException(MENSAJE_SESION_PLATAFORMA_INVALIDA);
    }
    const secreto = generarSecretoTotp();
    const cifrado = cifrarSecreto(clave, secreto, sesion.operadorId);
    const hash = hashDeIdentificadorSesion(sesion.identificador);
    const registrado = await disponible(function () {
      return repositorio.registrarTotp(hash, cifrado);
    });
    if (!registrado) {
      throw new ConflictException(MENSAJE_TOTP_YA_CONFIRMADO);
    }
    return { secreto, uri: uriOtpauth(operador.correo, secreto) };
  }

  private async pasoComprobado(
    sesion: SesionPlataformaActual,
    codigo: string,
    confirmado: boolean,
    ahora: number,
  ): Promise<number> {
    const clave = this.exigirClave();
    const repositorio = this.repositorio;
    const hash = hashDeIdentificadorSesion(sesion.identificador);
    const totp = await disponible(function () {
      return repositorio.totp(hash);
    });
    if (!totp || totp.confirmado !== confirmado) {
      throw codigoInvalido();
    }
    const secreto = await disponible(function () {
      return Promise.resolve(descifrarSecreto(clave, totp.secretoCifrado, sesion.operadorId));
    });
    const paso = pasoDelCodigo(secreto, codigo, ahora);
    if (paso === null) {
      throw codigoInvalido();
    }
    return paso;
  }

  async confirmarTotp(
    sesion: SesionPlataformaActual,
    codigo: string,
    ahora: number = Date.now(),
  ): Promise<ConfirmacionTotp> {
    const paso = await this.pasoComprobado(sesion, codigo, false, ahora);
    const codigos = generarCodigosRecuperacion();
    const nuevo = generarIdentificadorSesion();
    const repositorio = this.repositorio;
    const resultado = await disponible(function () {
      return repositorio.confirmarTotp(
        hashDeIdentificadorSesion(sesion.identificador),
        hashDeIdentificadorSesion(nuevo),
        paso,
        hashesDe(codigos),
      );
    });
    if (!resultado) {
      throw codigoInvalido();
    }
    return {
      codigosRecuperacion: codigos,
      sesionNueva:
        resultado === 'rotada' ? { identificador: nuevo, venceEn: sesion.venceEn } : null,
    };
  }

  async verificarTotp(
    sesion: SesionPlataformaActual,
    codigo: string,
    ahora: number = Date.now(),
  ): Promise<SesionRotada> {
    if (sesion.mfaCompletado) {
      throw new ConflictException(MENSAJE_MFA_YA_COMPLETO);
    }
    const paso = await this.pasoComprobado(sesion, codigo, true, ahora);
    const nuevo = generarIdentificadorSesion();
    const repositorio = this.repositorio;
    const verificado = await disponible(function () {
      return repositorio.verificarTotp(
        hashDeIdentificadorSesion(sesion.identificador),
        hashDeIdentificadorSesion(nuevo),
        paso,
      );
    });
    if (!verificado) {
      throw codigoInvalido();
    }
    return { identificador: nuevo, venceEn: sesion.venceEn };
  }

  async reautenticarTotp(
    sesion: SesionPlataformaActual,
    codigo: string,
    ahora: number = Date.now(),
  ): Promise<void> {
    const paso = await this.pasoComprobado(sesion, codigo, true, ahora);
    const repositorio = this.repositorio;
    const reautenticada = await disponible(function () {
      return repositorio.reautenticarTotp(hashDeIdentificadorSesion(sesion.identificador), paso);
    });
    if (!reautenticada) {
      throw codigoInvalido();
    }
  }

  async usarCodigoRecuperacion(
    sesion: SesionPlataformaActual,
    codigo: string,
  ): Promise<SesionRotada> {
    if (sesion.mfaCompletado) {
      throw new ConflictException(MENSAJE_MFA_YA_COMPLETO);
    }
    const hashCodigo = hashDeCodigoRecuperacion(codigo);
    if (!hashCodigo) {
      throw codigoInvalido();
    }
    const nuevo = generarIdentificadorSesion();
    const repositorio = this.repositorio;
    const usado = await disponible(function () {
      return repositorio.usarCodigoRecuperacion(
        hashDeIdentificadorSesion(sesion.identificador),
        hashDeIdentificadorSesion(nuevo),
        hashCodigo,
      );
    });
    if (!usado) {
      throw codigoInvalido();
    }
    return { identificador: nuevo, venceEn: sesion.venceEn };
  }

  async regenerarCodigos(sesion: SesionPlataformaActual): Promise<string[]> {
    const codigos = generarCodigosRecuperacion();
    const repositorio = this.repositorio;
    const regenerados = await disponible(function () {
      return repositorio.regenerarCodigos(
        hashDeIdentificadorSesion(sesion.identificador),
        hashesDe(codigos),
      );
    });
    if (!regenerados) {
      throw new ConflictException(MENSAJE_SIN_FACTOR_CONFIRMADO);
    }
    return codigos;
  }
}
