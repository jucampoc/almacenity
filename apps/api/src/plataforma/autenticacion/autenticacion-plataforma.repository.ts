import { Injectable } from '@nestjs/common';
import { ConexionPlataformaService } from '../conexion/conexion-plataforma.service';

export interface OperadorParaInicio {
  id: number;
  contrasenaHash: string;
  activo: boolean;
  correoVerificado: boolean;
  versionCredencial: number;
}

export interface OperadorResumen {
  id: number;
  nombre: string;
  correo: string;
}

interface FilaOperadorParaInicio {
  id: number;
  contrasena_hash: string;
  activo: boolean;
  correo_verificado: boolean;
  version_credencial: number;
}

@Injectable()
export class AutenticacionPlataformaRepository {
  constructor(private readonly conexion: ConexionPlataformaService) {}

  async buscarParaInicio(correo: string): Promise<OperadorParaInicio | null> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<FilaOperadorParaInicio[]>`
        SELECT "id", "contrasena_hash", "activo", "correo_verificado_en" IS NOT NULL AS "correo_verificado",
               "version_credencial"
        FROM public."operadores_plataforma"
        WHERE "correo" = ${correo}`;
    });
    const fila = filas[0];
    if (!fila) {
      return null;
    }
    return {
      id: fila.id,
      contrasenaHash: fila.contrasena_hash,
      activo: fila.activo,
      correoVerificado: fila.correo_verificado,
      versionCredencial: fila.version_credencial,
    };
  }

  async buscarResumen(id: number): Promise<OperadorResumen | null> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<OperadorResumen[]>`
        SELECT "id", "nombre", "correo"
        FROM public."operadores_plataforma"
        WHERE "id" = ${id}::integer`;
    });
    return filas[0] ?? null;
  }

  async auditarReenvioSinPermiso(hashSesion: string, avisoId: number): Promise<void> {
    await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw`
        SELECT public.rechazar_reenvio_sin_permiso_operador(${hashSesion}, ${avisoId}::integer)::text`;
    });
  }

  async permisos(id: number, versionCredencial: number): Promise<string[]> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<{ permisos: string[] }[]>`
        SELECT "permisos"
        FROM public."operadores_plataforma"
        WHERE "id" = ${id}::integer AND "activo" AND "version_credencial" = ${versionCredencial}::integer`;
    });
    return filas[0]?.permisos ?? [];
  }
}
