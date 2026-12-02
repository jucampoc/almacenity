import { Injectable } from '@nestjs/common';
import {
  type ClientePlataforma,
  ConexionPlataformaService,
} from '../conexion/conexion-plataforma.service';
import {
  calcularHashToken,
  esFormatoDeToken,
  generarTokenVerificacion,
} from '../verificacion-correo/token-verificacion';

export const MENSAJE_SESIONES_NO_DISPONIBLES =
  'No se pudo comprobar la sesión en este momento. Intenta de nuevo más tarde.';

export interface SesionCreada {
  identificador: string;
}

export interface SesionOperadorValida {
  operadorId: number;
  versionCredencial: number;
  mfaCompletado: boolean;
  venceEn: Date;
}

interface FilaValidada {
  operador_id: number;
  version_credencial: number;
  mfa_completado: boolean;
  vence_en: Date;
}

export class ErrorSesionesNoDisponibles extends Error {
  constructor() {
    super(MENSAJE_SESIONES_NO_DISPONIBLES);
    this.name = 'ErrorSesionesNoDisponibles';
  }
}

export function generarIdentificadorSesion(): string {
  return generarTokenVerificacion();
}

export function esFormatoDeIdentificadorSesion(identificador: unknown): identificador is string {
  return typeof identificador === 'string' && esFormatoDeToken(identificador);
}

export function hashDeIdentificadorSesion(identificador: string): string {
  return calcularHashToken(identificador);
}

@Injectable()
export class SesionesPlataformaService {
  constructor(private readonly conexion: ConexionPlataformaService) {}

  async crear(operadorId: number): Promise<SesionCreada | null> {
    if (!Number.isInteger(operadorId) || operadorId <= 0) {
      return null;
    }
    const identificador = generarIdentificadorSesion();
    const hash = hashDeIdentificadorSesion(identificador);
    const filas = await this.consultar(function (cliente) {
      return cliente.$queryRaw<{ id: number | null }[]>`
        SELECT public.crear_sesion_operador(${operadorId}::integer, ${hash}) AS "id"`;
    });
    return typeof filas[0]?.id === 'number' ? { identificador } : null;
  }

  async validar(identificador: unknown): Promise<SesionOperadorValida | null> {
    if (!esFormatoDeIdentificadorSesion(identificador)) {
      return null;
    }
    const hash = hashDeIdentificadorSesion(identificador);
    const filas = await this.consultar(function (cliente) {
      return cliente.$queryRaw<FilaValidada[]>`
        SELECT "operador_id", "version_credencial", "mfa_completado", "vence_en"
        FROM public.validar_sesion_operador(${hash})`;
    });
    const fila = filas[0];
    if (!fila) {
      return null;
    }
    return {
      operadorId: fila.operador_id,
      versionCredencial: fila.version_credencial,
      mfaCompletado: fila.mfa_completado,
      venceEn: fila.vence_en,
    };
  }

  async cerrar(identificador: unknown): Promise<boolean> {
    if (!esFormatoDeIdentificadorSesion(identificador)) {
      return false;
    }
    const hash = hashDeIdentificadorSesion(identificador);
    const filas = await this.consultar(function (cliente) {
      return cliente.$queryRaw<{ cerrada: boolean }[]>`
        SELECT public.cerrar_sesion_operador(${hash}) AS "cerrada"`;
    });
    return filas[0]?.cerrada === true;
  }

  async revocarTodas(identificador: unknown): Promise<number> {
    if (!esFormatoDeIdentificadorSesion(identificador)) {
      return 0;
    }
    const hash = hashDeIdentificadorSesion(identificador);
    const filas = await this.consultar(function (cliente) {
      return cliente.$queryRaw<{ total: number }[]>`
        SELECT public.revocar_sesiones_operador(${hash}) AS "total"`;
    });
    return filas[0]?.total ?? 0;
  }

  private async consultar<T>(operacion: (cliente: ClientePlataforma) => Promise<T>): Promise<T> {
    try {
      return await this.conexion.ejecutar(operacion);
    } catch {
      throw new ErrorSesionesNoDisponibles();
    }
  }
}
