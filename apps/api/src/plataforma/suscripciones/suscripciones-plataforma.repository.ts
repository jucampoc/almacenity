import { Injectable } from '@nestjs/common';
import type {
  CobroSuscripcion,
  SolicitudReemplazarSuscripcion,
  SolicitudRegistrarCobro,
  SolicitudRegistrarSuscripcion,
  SuscripcionHistorial,
} from '@almacenity/tipos';
import { ConexionPlataformaService } from '../conexion/conexion-plataforma.service';

type ImpedimentoContratacion = 'plan_inexistente' | 'fecha_invalida' | 'precio_cambiado';

export type ResultadoRegistrarSuscripcion =
  | 'registrada'
  | 'sin_cambios'
  | 'con_suscripcion'
  | 'interna'
  | 'inexistente'
  | ImpedimentoContratacion
  | null;

export type ResultadoReemplazarSuscripcion =
  | 'reemplazada'
  | 'sin_suscripcion'
  | 'suscripcion_cambiada'
  | 'invalido'
  | 'inexistente'
  | ImpedimentoContratacion
  | null;

export interface CobroRegistrado {
  resultado:
    | 'registrado'
    | 'repetido'
    | 'clave_en_uso'
    | 'sin_suscripcion'
    | 'suscripcion_cambiada'
    | 'periodo'
    | 'monto'
    | 'fecha_invalida'
    | 'invalido'
    | 'inexistente';
  cobro: number | null;
  reactivada: boolean;
}

export type ResultadoAnularCobro = 'anulado' | 'ya_anulado' | 'invalido' | 'inexistente' | null;

type FilaCobro = CobroSuscripcion & { suscripcionId: number };

@Injectable()
export class SuscripcionesPlataformaRepository {
  constructor(private readonly conexion: ConexionPlataformaService) {}

  historial(empresaId: number): Promise<SuscripcionHistorial[]> {
    return this.conexion.ejecutar(async function (cliente) {
      const suscripciones = await cliente.$queryRaw<Omit<SuscripcionHistorial, 'cobros'>[]>`
        SELECT s."id", s."plan_id" AS "planId", p."nombre" AS "plan",
               s."precio_pactado_cop"::float8 AS "precioPactadoCop",
               s."contratada_el"::text AS "contratadaEl", r."nombre" AS "registradaPor",
               s."registrada_en" AS "registradaEn", c."nombre" AS "cerradaPor",
               s."cerrada_en" AS "cerradaEn", s."motivo_cierre" AS "motivoCierre"
        FROM public."suscripciones" s
        JOIN public."planes" p ON p."id" = s."plan_id"
        JOIN public."operadores_plataforma" r ON r."id" = s."registrada_por"
        LEFT JOIN public."operadores_plataforma" c ON c."id" = s."cerrada_por"
        WHERE s."empresa_id" = ${empresaId}::integer
        ORDER BY s."id" DESC`;
      const cobros = await cliente.$queryRaw<FilaCobro[]>`
        SELECT c."id", c."suscripcion_id" AS "suscripcionId",
               c."periodo_desde"::text AS "periodoDesde", c."periodo_hasta"::text AS "periodoHasta",
               c."monto_cop"::float8 AS "montoCop", c."fecha_pago"::text AS "fechaPago",
               c."referencia", r."nombre" AS "registradoPor", c."registrado_en" AS "registradoEn",
               a."nombre" AS "anuladoPor", c."anulado_en" AS "anuladoEn",
               c."motivo_anulacion" AS "motivoAnulacion"
        FROM public."cobros_suscripcion" c
        JOIN public."suscripciones" s ON s."id" = c."suscripcion_id"
        JOIN public."operadores_plataforma" r ON r."id" = c."registrado_por"
        LEFT JOIN public."operadores_plataforma" a ON a."id" = c."anulado_por"
        WHERE s."empresa_id" = ${empresaId}::integer
        ORDER BY c."id" DESC`;
      return suscripciones.map(function (suscripcion) {
        return {
          ...suscripcion,
          cobros: cobros
            .filter(function (cobro) {
              return cobro.suscripcionId === suscripcion.id;
            })
            .map(function ({ suscripcionId, ...cobro }) {
              void suscripcionId;
              return cobro;
            }),
        };
      });
    });
  }

  async registrar(
    hashSesion: string,
    empresaId: number,
    datos: SolicitudRegistrarSuscripcion,
  ): Promise<ResultadoRegistrarSuscripcion> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<{ resultado: ResultadoRegistrarSuscripcion }[]>`
        SELECT public.registrar_suscripcion_empresa(${hashSesion}, ${empresaId}::integer,
          ${datos.planId}::integer, ${datos.contratadaEl}::text::date,
          ${String(datos.precioEsperado)}::text::numeric) AS "resultado"`;
    });
    return filas[0]?.resultado ?? null;
  }

  async reemplazar(
    hashSesion: string,
    empresaId: number,
    datos: SolicitudReemplazarSuscripcion,
  ): Promise<ResultadoReemplazarSuscripcion> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<{ resultado: ResultadoReemplazarSuscripcion }[]>`
        SELECT public.reemplazar_suscripcion_empresa(${hashSesion}, ${empresaId}::integer,
          ${datos.suscripcionId}::integer, ${datos.planId}::integer,
          ${datos.contratadaEl}::text::date, ${String(datos.precioEsperado)}::text::numeric,
          ${datos.motivo}) AS "resultado"`;
    });
    return filas[0]?.resultado ?? null;
  }

  async registrarCobro(
    hashSesion: string,
    empresaId: number,
    datos: SolicitudRegistrarCobro,
  ): Promise<CobroRegistrado | null> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<CobroRegistrado[]>`
        SELECT "resultado", "cobro", "reactivada"
        FROM public.registrar_cobro_suscripcion(${hashSesion}, ${empresaId}::integer,
          ${datos.suscripcionId}::integer, ${datos.periodoDesde}::text::date,
          ${String(datos.montoCop)}::text::numeric, ${datos.fechaPago}::text::date,
          ${datos.referencia}, ${datos.claveIdempotencia})`;
    });
    return filas[0] ?? null;
  }

  async anularCobro(
    hashSesion: string,
    empresaId: number,
    cobroId: number,
    motivo: string,
  ): Promise<ResultadoAnularCobro> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<{ resultado: ResultadoAnularCobro }[]>`
        SELECT public.anular_cobro_suscripcion(${hashSesion}, ${empresaId}::integer,
          ${cobroId}::integer, ${motivo}) AS "resultado"`;
    });
    return filas[0]?.resultado ?? null;
  }

  async suspenderPorImpago(): Promise<number> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<{ suspendidas: number }[]>`
        SELECT public.suspender_empresas_por_impago() AS "suspendidas"`;
    });
    return filas[0]?.suspendidas ?? 0;
  }
}
