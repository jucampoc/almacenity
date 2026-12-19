import { Injectable } from '@nestjs/common';
import type {
  EmpresaPlataforma as DatosEmpresaPlataforma,
  EstadoOperativoEmpresa,
  FiltroSuscripcion,
  PlanPlataforma,
  SuscripcionEmpresa,
} from '@almacenity/tipos';
import { Prisma } from '../../generated/prisma/client';
import { ConexionPlataformaService } from '../conexion/conexion-plataforma.service';

export type EmpresaPlataforma = Omit<DatosEmpresaPlataforma, 'creadoEn' | 'suscripcion'> & {
  creadoEn: Date;
  suscripcion: (Omit<SuscripcionEmpresa, 'registradaEn'> & { registradaEn: Date }) | null;
};

type FilaEmpresa = Omit<EmpresaPlataforma, 'suscripcion'> & {
  suscripcionId: number | null;
  datosSuscripcion: Omit<SuscripcionEmpresa, 'registradaEn'>;
  registradaEn: Date;
};

const SITUACION = Prisma.sql`CASE WHEN e."interna" THEN 'no_facturable'
  WHEN s."id" IS NULL THEN 'sin_suscripcion' ELSE 'con_suscripcion' END`;

export type EstadoOperativo = EstadoOperativoEmpresa;

export type ResultadoCambioEstado =
  | 'cambiado'
  | 'repetido'
  | 'clave_en_uso'
  | 'version'
  | 'transicion'
  | 'interna'
  | 'impago'
  | 'no_impago'
  | 'invalido'
  | 'inexistente';

export interface CambioEstadoRegistrado {
  resultado: ResultadoCambioEstado;
  estado: EstadoOperativo | null;
  version: number | null;
}

export interface DatosConversionSuspension {
  motivo: string;
  versionEsperada: number;
  clave: string;
}

export interface DatosCambioEstado extends DatosConversionSuspension {
  nuevo: EstadoOperativo;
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
    suscripcion: FiltroSuscripcion | null,
  ): Promise<EmpresaPlataforma[]> {
    return this.consultar(Prisma.sql`
      WHERE strpos(lower(e."nombre"), lower(${nombre}::text)) > 0
        AND (${estado}::text IS NULL OR e."estado_operativo" = ${estado}::text)
        AND (${suscripcion}::text IS NULL OR ${suscripcion}::text IN (${SITUACION}, x."estado"))`);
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

  async convertirEnManual(
    hashSesion: string,
    empresaId: number,
    datos: DatosConversionSuspension,
  ): Promise<CambioEstadoRegistrado | null> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<CambioEstadoRegistrado[]>`
        SELECT "resultado", "estado", "version"
        FROM public.convertir_suspension_manual(${hashSesion}, ${empresaId}::integer,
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
               public.suspendida_por_impago(e."id") AS "suspendidaPorImpago",
               ${SITUACION} AS "situacionSuscripcion", s."id" AS "suscripcionId",
               s."registrada_en" AS "registradaEn", e."creado_en" AS "creadoEn",
               json_build_object('id', s."id", 'planId', s."plan_id", 'plan', p."nombre",
                 'precioPactadoCop', s."precio_pactado_cop",
                 'limiteUsuarios', s."limite_usuarios",
                 'limiteProductosActivos', s."limite_productos_activos",
                 'limiteAlmacenamientoBytes', s."limite_almacenamiento_bytes", 'contratadaEl', s."contratada_el",
                 'estadoComercial', x."estado", 'periodoPendienteDesde', x."desde",
                 'periodoPendienteHasta', x."hasta", 'graciaHasta', x."gracia_hasta",
                 'terminaEl', CASE WHEN EXISTS (SELECT 1 FROM public."terminaciones_suscripcion" t
                   WHERE t."suscripcion_id" = s."id" AND t."anulada_en" IS NULL)
                   THEN public.fin_pagado_suscripcion(s."id") END
               ) AS "datosSuscripcion"
        FROM public."empresas" e
        LEFT JOIN public."suscripciones" s ON s."empresa_id" = e."id" AND s."cerrada_en" IS NULL
        LEFT JOIN public."planes" p ON p."id" = s."plan_id"
        LEFT JOIN LATERAL public.situacion_suscripcion(s."id") x ON true
        ${condicion}
        ORDER BY e."id"`;
      return filas.map(function ({ suscripcionId, datosSuscripcion, registradaEn, ...empresa }) {
        return {
          ...empresa,
          suscripcion: suscripcionId === null ? null : { ...datosSuscripcion, registradaEn },
        };
      });
    });
  }
}
