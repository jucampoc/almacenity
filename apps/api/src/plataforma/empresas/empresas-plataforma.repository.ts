import { Injectable } from '@nestjs/common';
import type {
  EmpresaPlataforma as DatosEmpresaPlataforma,
  EstadoOperativoEmpresa,
  PlanPlataforma,
  SituacionSuscripcion,
  SuscripcionEmpresa,
} from '@almacenity/tipos';
import { Prisma } from '../../generated/prisma/client';
import { ConexionPlataformaService } from '../conexion/conexion-plataforma.service';

export type EmpresaPlataforma = Omit<DatosEmpresaPlataforma, 'creadoEn' | 'suscripcion'> & {
  creadoEn: Date;
  suscripcion: (Omit<SuscripcionEmpresa, 'registradaEn'> & { registradaEn: Date }) | null;
};

type FilaEmpresa = Omit<EmpresaPlataforma, 'suscripcion'> & {
  planId: number | null;
  plan: string | null;
  registradaEn: Date | null;
};

const SITUACION = Prisma.sql`CASE WHEN e."interna" THEN 'no_facturable'
  WHEN s."id" IS NULL THEN 'sin_suscripcion' ELSE 'con_suscripcion' END`;

export type ResultadoRegistrarSuscripcion =
  | 'registrada'
  | 'sin_cambios'
  | 'con_otro_plan'
  | 'interna'
  | 'plan_inexistente'
  | 'inexistente'
  | null;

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

  listar(
    nombre: string,
    estado: EstadoOperativo | null,
    suscripcion: SituacionSuscripcion | null,
  ): Promise<EmpresaPlataforma[]> {
    return this.consultar(Prisma.sql`
      WHERE strpos(lower(e."nombre"), lower(${nombre}::text)) > 0
        AND (${estado}::text IS NULL OR e."estado_operativo" = ${estado}::text)
        AND (${suscripcion}::text IS NULL OR ${SITUACION} = ${suscripcion}::text)`);
  }

  listarPlanes(): Promise<PlanPlataforma[]> {
    return this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<PlanPlataforma[]>`
        SELECT "id", "nombre", "precio_mensual_cop"::float8 AS "precioMensualCop",
               "limite_usuarios" AS "limiteUsuarios",
               "limite_productos_activos" AS "limiteProductosActivos",
               "limite_almacenamiento_bytes"::float8 AS "limiteAlmacenamientoBytes"
        FROM public."planes"
        ORDER BY "id"`;
    });
  }

  async registrarSuscripcion(
    hashSesion: string,
    empresaId: number,
    planId: number,
  ): Promise<ResultadoRegistrarSuscripcion> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<{ resultado: ResultadoRegistrarSuscripcion }[]>`
        SELECT public.registrar_suscripcion_empresa(${hashSesion}, ${empresaId}::integer,
          ${planId}::integer) AS "resultado"`;
    });
    return filas[0]?.resultado ?? null;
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
    const filas = await this.consultar(Prisma.sql`WHERE e."id" = ${id}::integer`);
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

  private consultar(condicion: Prisma.Sql): Promise<EmpresaPlataforma[]> {
    return this.conexion.ejecutar(async function (cliente) {
      const filas = await cliente.$queryRaw<FilaEmpresa[]>`
        SELECT e."id", e."nombre", e."identificador", e."subdominio",
               e."codigo_empresa" AS "codigoEmpresa", e."interna", e."activa",
               e."estado_operativo" AS "estadoOperativo", e."version_estado" AS "versionEstado",
               ${SITUACION} AS "situacionSuscripcion", s."plan_id" AS "planId", p."nombre" AS "plan",
               s."registrada_en" AS "registradaEn", e."creado_en" AS "creadoEn"
        FROM public."empresas" e
        LEFT JOIN public."suscripciones" s ON s."empresa_id" = e."id"
        LEFT JOIN public."planes" p ON p."id" = s."plan_id"
        ${condicion}
        ORDER BY e."id"`;
      return filas.map(function ({ planId, plan, registradaEn, ...empresa }) {
        return {
          ...empresa,
          suscripcion:
            planId === null || plan === null || registradaEn === null
              ? null
              : { planId, plan, registradaEn },
        };
      });
    });
  }
}
