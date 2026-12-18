import { Injectable } from '@nestjs/common';
import type {
  EmpresaPlataforma as DatosEmpresaPlataforma,
  EstadoOperativoEmpresa,
} from '@almacenity/tipos';
import { ConexionPlataformaService } from '../conexion/conexion-plataforma.service';

export type EmpresaPlataforma = Omit<DatosEmpresaPlataforma, 'creadoEn'> & { creadoEn: Date };

export type EstadoOperativo = EstadoOperativoEmpresa;

export type ResultadoCambioEstado =
  | 'cambiado'
  | 'repetido'
  | 'clave_en_uso'
  | 'version'
  | 'transicion'
  | 'interna'
  | 'invalido'
  | 'inexistente';

export interface CambioEstadoRegistrado {
  resultado: ResultadoCambioEstado;
  estado: EstadoOperativo | null;
  version: number | null;
}

export interface DatosCambioEstado {
  nuevo: EstadoOperativo;
  motivo: string;
  versionEsperada: number;
  clave: string;
}

export type ResultadoCambioSubdominio =
  'cambiado' | 'sin_cambios' | 'invalido' | 'ocupado' | 'inexistente' | null;

export type ResultadoAsignarCodigo =
  | 'asignado'
  | 'sin_cambios'
  | 'ya_asignado'
  | 'invalido'
  | 'ocupado'
  | 'retirado'
  | 'inexistente'
  | null;

export type ResultadoCrearEmpresa = 'creada' | 'invalida' | 'ocupada';

export type ResultadoEmitirInvitacion =
  'emitida' | 'inexistente' | 'con_dueno' | 'invalida' | 'sin_codigo' | 'correo_en_uso';

export interface EmpresaCreada {
  resultado: ResultadoCrearEmpresa;
  empresaId: number | null;
}

export interface InvitacionEmitida {
  resultado: ResultadoEmitirInvitacion;
  venceEn: Date | null;
  codigoEmpresa: string | null;
  correoDestino: string | null;
}

@Injectable()
export class EmpresasPlataformaRepository {
  constructor(private readonly conexion: ConexionPlataformaService) {}

  listar(nombre: string, estado: EstadoOperativo | null): Promise<EmpresaPlataforma[]> {
    return this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<EmpresaPlataforma[]>`
        SELECT "id", "nombre", "identificador", "subdominio", "codigo_empresa" AS "codigoEmpresa",
               "interna", "activa",
               "estado_operativo" AS "estadoOperativo", "version_estado" AS "versionEstado",
               "creado_en" AS "creadoEn"
        FROM public."empresas"
        WHERE strpos(lower("nombre"), lower(${nombre}::text)) > 0
          AND (${estado}::text IS NULL OR "estado_operativo" = ${estado}::text)
        ORDER BY "id"`;
    });
  }

  async cambiarSubdominio(
    hashSesion: string,
    empresaId: number,
    subdominio: string,
  ): Promise<ResultadoCambioSubdominio> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<{ resultado: ResultadoCambioSubdominio }[]>`
        SELECT public.cambiar_subdominio_empresa(${hashSesion}, ${empresaId}::integer, ${subdominio}) AS "resultado"`;
    });
    return filas[0]?.resultado ?? null;
  }

  async asignarCodigo(
    hashSesion: string,
    empresaId: number,
    codigo: string,
  ): Promise<ResultadoAsignarCodigo> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<{ resultado: ResultadoAsignarCodigo }[]>`
        SELECT public.asignar_codigo_empresa(${hashSesion}, ${empresaId}::integer, ${codigo}) AS "resultado"`;
    });
    return filas[0]?.resultado ?? null;
  }

  async crear(
    hashSesion: string,
    nombre: string,
    identificador: string,
    subdominio: string,
  ): Promise<EmpresaCreada | null> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<EmpresaCreada[]>`
        SELECT "resultado", "empresa_id" AS "empresaId"
        FROM public.crear_empresa(${hashSesion}, ${nombre}, ${identificador}, ${subdominio})`;
    });
    return filas[0] ?? null;
  }

  async invitarPrimerAdministrador(
    hashSesion: string,
    empresaId: number,
    nombre: string,
    correo: string,
    tokenHash: string,
  ): Promise<InvitacionEmitida | null> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<InvitacionEmitida[]>`
        SELECT "resultado", "vence_en" AS "venceEn", "codigo_empresa" AS "codigoEmpresa",
          "correo_destino" AS "correoDestino"
        FROM public.invitar_primer_administrador(${hashSesion}, ${empresaId}::integer, ${nombre},
          ${correo}, ${tokenHash})`;
    });
    return filas[0] ?? null;
  }

  async buscar(id: number): Promise<EmpresaPlataforma | null> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<EmpresaPlataforma[]>`
        SELECT "id", "nombre", "identificador", "subdominio", "codigo_empresa" AS "codigoEmpresa",
               "interna", "activa",
               "estado_operativo" AS "estadoOperativo", "version_estado" AS "versionEstado",
               "creado_en" AS "creadoEn"
        FROM public."empresas" WHERE "id" = ${id}::integer`;
    });
    return filas[0] ?? null;
  }

  async cambiarEstado(
    hashSesion: string,
    empresaId: number,
    datos: DatosCambioEstado,
  ): Promise<CambioEstadoRegistrado | null> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<CambioEstadoRegistrado[]>`
        SELECT "resultado", "estado", "version"
        FROM public.cambiar_estado_empresa(${hashSesion}, ${empresaId}::integer, ${datos.nuevo},
          ${datos.motivo}, ${datos.versionEsperada}::integer, ${datos.clave})`;
    });
    return filas[0] ?? null;
  }
}
