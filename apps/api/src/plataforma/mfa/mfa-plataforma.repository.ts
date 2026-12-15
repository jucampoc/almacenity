import { Injectable } from '@nestjs/common';
import { ConexionPlataformaService } from '../conexion/conexion-plataforma.service';

export interface EstadoMfa {
  mfaCompletado: boolean;
  totpConfirmado: boolean;
  totpPendiente: boolean;
  codigosDisponibles: number;
  passkeys: number;
}

export interface TotpRegistrado {
  secretoCifrado: string;
  confirmado: boolean;
}

export type ResultadoConfirmacion = 'rotada' | 'confirmada' | null;

interface FilaEstado {
  mfa_completado: boolean;
  totp_confirmado: boolean;
  totp_pendiente: boolean;
  codigos_disponibles: number;
  passkeys: number;
}

@Injectable()
export class MfaPlataformaRepository {
  constructor(private readonly conexion: ConexionPlataformaService) {}

  async estado(hashSesion: string): Promise<EstadoMfa | null> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<FilaEstado[]>`
        SELECT "mfa_completado", "totp_confirmado", "totp_pendiente", "codigos_disponibles", "passkeys"
        FROM public.estado_mfa_operador(${hashSesion})`;
    });
    const fila = filas[0];
    return fila
      ? {
          mfaCompletado: fila.mfa_completado,
          totpConfirmado: fila.totp_confirmado,
          totpPendiente: fila.totp_pendiente,
          codigosDisponibles: fila.codigos_disponibles,
          passkeys: fila.passkeys,
        }
      : null;
  }

  async registrarTotp(hashSesion: string, secretoCifrado: string): Promise<boolean> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<{ registrado: boolean }[]>`
        SELECT public.registrar_totp_operador(${hashSesion}, ${secretoCifrado}) AS "registrado"`;
    });
    return filas[0]?.registrado === true;
  }

  async totp(hashSesion: string): Promise<TotpRegistrado | null> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<{ secreto_cifrado: string; confirmado: boolean }[]>`
        SELECT "secreto_cifrado", "confirmado" FROM public.totp_operador(${hashSesion})`;
    });
    const fila = filas[0];
    return fila ? { secretoCifrado: fila.secreto_cifrado, confirmado: fila.confirmado } : null;
  }

  async confirmarTotp(
    hashSesion: string,
    hashNuevo: string,
    paso: number,
    hashesCodigos: string[],
  ): Promise<ResultadoConfirmacion> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<{ resultado: ResultadoConfirmacion }[]>`
        SELECT public.confirmar_totp_operador(
          ${hashSesion}, ${hashNuevo}, ${paso}::bigint, ${hashesCodigos}::text[]) AS "resultado"`;
    });
    return filas[0]?.resultado ?? null;
  }

  async verificarTotp(hashSesion: string, hashNuevo: string, paso: number): Promise<boolean> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<{ verificado: boolean }[]>`
        SELECT public.verificar_totp_operador(${hashSesion}, ${hashNuevo}, ${paso}::bigint) AS "verificado"`;
    });
    return filas[0]?.verificado === true;
  }

  async reautenticarTotp(hashSesion: string, paso: number): Promise<boolean> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<{ reautenticada: boolean }[]>`
        SELECT public.reautenticar_totp_operador(${hashSesion}, ${paso}::bigint) AS "reautenticada"`;
    });
    return filas[0]?.reautenticada === true;
  }

  async usarCodigoRecuperacion(
    hashSesion: string,
    hashNuevo: string,
    hashCodigo: string,
  ): Promise<boolean> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<{ usado: boolean }[]>`
        SELECT public.usar_codigo_recuperacion_operador(${hashSesion}, ${hashNuevo}, ${hashCodigo}) AS "usado"`;
    });
    return filas[0]?.usado === true;
  }

  async regenerarCodigos(hashSesion: string, hashesCodigos: string[]): Promise<boolean> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<{ regenerados: boolean }[]>`
        SELECT public.regenerar_codigos_recuperacion_operador(${hashSesion}, ${hashesCodigos}::text[]) AS "regenerados"`;
    });
    return filas[0]?.regenerados === true;
  }
}
