import { Injectable } from '@nestjs/common';
import type {
  AvisoSuscripcion,
  CobroSuscripcion,
  PeriodoPorCobrar,
  SaldoSuscripcion,
  SolicitudReemplazarSuscripcion,
  SolicitudRegistrarCobro,
  SolicitudRegistrarSaldo,
  SolicitudRegistrarSuscripcion,
  SolicitudTerminarSuscripcion,
  SuscripcionHistorial,
  TerminacionSuscripcion,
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

export type ResultadoAnular = 'anulado' | 'ya_anulado' | 'invalido' | 'inexistente';

export interface CobroAnulado {
  resultado: ResultadoAnular;
  suspendida: boolean;
}

export interface TerminacionRegistrada {
  resultado:
    | 'terminada'
    | 'programada'
    | 'en_terminacion'
    | 'sin_suscripcion'
    | 'suscripcion_cambiada'
    | 'invalido'
    | 'inexistente';
  cierraEl: string | null;
}

export type ResultadoAnularTerminacion =
  | 'anulada'
  | 'sin_terminacion'
  | 'sin_suscripcion'
  | 'suscripcion_cambiada'
  | 'invalido'
  | 'inexistente'
  | null;

export type ResultadoLiquidarSaldo =
  'liquidado' | 'ya_liquidado' | 'anulado' | 'invalido' | 'inexistente' | null;

export interface SaldoRegistrado {
  resultado: 'registrado' | 'repetido' | 'clave_en_uso' | 'abierta' | 'invalido' | 'inexistente';
  saldo: number | null;
}

type DeSuscripcion<T> = T & { suscripcionId: number };

function deSuscripcion<T>(filas: DeSuscripcion<T>[], id: number): T[] {
  return filas
    .filter(function (fila) {
      return fila.suscripcionId === id;
    })
    .map(function (fila) {
      const propia: Partial<DeSuscripcion<T>> = { ...fila };
      delete propia.suscripcionId;
      return propia as T;
    });
}

@Injectable()
export class SuscripcionesPlataformaRepository {
  constructor(private readonly conexion: ConexionPlataformaService) {}

  historial(empresaId: number): Promise<SuscripcionHistorial[]> {
    return this.conexion.ejecutar(async function (cliente) {
      const suscripciones = await cliente.$queryRaw<
        Omit<SuscripcionHistorial, 'cobros' | 'saldos' | 'avisos' | 'terminaciones'>[]
      >`
        SELECT s."id", s."plan_id" AS "planId", p."nombre" AS "plan",
               s."precio_pactado_cop"::float8 AS "precioPactadoCop",
               s."limite_usuarios" AS "limiteUsuarios",
               s."limite_productos_activos" AS "limiteProductosActivos",
               s."limite_almacenamiento_bytes"::float8 AS "limiteAlmacenamientoBytes",
               s."contratada_el"::text AS "contratadaEl", r."nombre" AS "registradaPor",
               s."registrada_en" AS "registradaEn", c."nombre" AS "cerradaPor",
               s."cerrada_en" AS "cerradaEn", s."motivo_cierre" AS "motivoCierre",
               s."cerrada_el"::text AS "cerradaEl", s."tipo_cierre" AS "tipoCierre"
        FROM public."suscripciones" s
        JOIN public."planes" p ON p."id" = s."plan_id"
        JOIN public."operadores_plataforma" r ON r."id" = s."registrada_por"
        LEFT JOIN public."operadores_plataforma" c ON c."id" = s."cerrada_por"
        WHERE s."empresa_id" = ${empresaId}::integer
        ORDER BY s."id" DESC`;
      const cobros = await cliente.$queryRaw<DeSuscripcion<CobroSuscripcion>[]>`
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
      const saldos = await cliente.$queryRaw<DeSuscripcion<SaldoSuscripcion>[]>`
        SELECT b."id", b."suscripcion_id" AS "suscripcionId", b."sentido",
               b."monto_cop"::float8 AS "montoCop", b."motivo", r."nombre" AS "registradoPor",
               b."registrado_en" AS "registradoEn", a."nombre" AS "anuladoPor",
               b."anulado_en" AS "anuladoEn", b."motivo_anulacion" AS "motivoAnulacion",
               l."nombre" AS "liquidadoPor", b."liquidado_en" AS "liquidadoEn",
               b."motivo_liquidacion" AS "motivoLiquidacion"
        FROM public."saldos_suscripcion" b
        JOIN public."suscripciones" s ON s."id" = b."suscripcion_id"
        JOIN public."operadores_plataforma" r ON r."id" = b."registrado_por"
        LEFT JOIN public."operadores_plataforma" a ON a."id" = b."anulado_por"
        LEFT JOIN public."operadores_plataforma" l ON l."id" = b."liquidado_por"
        WHERE s."empresa_id" = ${empresaId}::integer
        ORDER BY b."id" DESC`;
      const avisos = await cliente.$queryRaw<DeSuscripcion<AvisoSuscripcion>[]>`
        SELECT "id", "suscripcion_id" AS "suscripcionId", "tipo", "estado",
               "periodo_desde"::text AS "periodoDesde", "creado_en" AS "creadoEn",
               "resuelto_en" AS "resueltoEn"
        FROM public."avisos_suscripcion"
        WHERE "empresa_id" = ${empresaId}::integer
        ORDER BY "id" DESC`;
      const terminaciones = await cliente.$queryRaw<DeSuscripcion<TerminacionSuscripcion>[]>`
        SELECT t."id", t."suscripcion_id" AS "suscripcionId", t."motivo",
               r."nombre" AS "solicitadaPor", t."solicitada_en" AS "solicitadaEn",
               a."nombre" AS "anuladaPor", t."anulada_en" AS "anuladaEn",
               t."motivo_anulacion" AS "motivoAnulacion"
        FROM public."terminaciones_suscripcion" t
        JOIN public."suscripciones" s ON s."id" = t."suscripcion_id"
        JOIN public."operadores_plataforma" r ON r."id" = t."solicitada_por"
        LEFT JOIN public."operadores_plataforma" a ON a."id" = t."anulada_por"
        WHERE s."empresa_id" = ${empresaId}::integer
        ORDER BY t."id" DESC`;
      return suscripciones.map(function (suscripcion) {
        return {
          ...suscripcion,
          cobros: deSuscripcion(cobros, suscripcion.id),
          saldos: deSuscripcion(saldos, suscripcion.id),
          avisos: deSuscripcion(avisos, suscripcion.id),
          terminaciones: deSuscripcion(terminaciones, suscripcion.id),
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

  async terminar(
    hashSesion: string,
    empresaId: number,
    datos: SolicitudTerminarSuscripcion,
  ): Promise<TerminacionRegistrada | null> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<TerminacionRegistrada[]>`
        SELECT "resultado", "cierra_el"::text AS "cierraEl"
        FROM public.terminar_suscripcion_empresa(${hashSesion}, ${empresaId}::integer,
          ${datos.suscripcionId}::integer, ${datos.motivo})`;
    });
    return filas[0] ?? null;
  }

  async anularTerminacion(
    hashSesion: string,
    empresaId: number,
    datos: SolicitudTerminarSuscripcion,
  ): Promise<ResultadoAnularTerminacion> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<{ resultado: ResultadoAnularTerminacion }[]>`
        SELECT public.anular_terminacion_suscripcion(${hashSesion}, ${empresaId}::integer,
          ${datos.suscripcionId}::integer, ${datos.motivo}) AS "resultado"`;
    });
    return filas[0]?.resultado ?? null;
  }

  async liquidarSaldo(
    hashSesion: string,
    empresaId: number,
    saldoId: number,
    motivo: string,
  ): Promise<ResultadoLiquidarSaldo> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<{ resultado: ResultadoLiquidarSaldo }[]>`
        SELECT public.liquidar_saldo_suscripcion(${hashSesion}, ${empresaId}::integer,
          ${saldoId}::integer, ${motivo}) AS "resultado"`;
    });
    return filas[0]?.resultado ?? null;
  }

  async registrarSaldo(
    hashSesion: string,
    empresaId: number,
    suscripcionId: number,
    datos: SolicitudRegistrarSaldo,
  ): Promise<SaldoRegistrado | null> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<SaldoRegistrado[]>`
        SELECT "resultado", "saldo"
        FROM public.registrar_saldo_suscripcion(${hashSesion}, ${empresaId}::integer,
          ${suscripcionId}::integer, ${datos.sentido}, ${String(datos.montoCop)}::text::numeric,
          ${datos.motivo}, ${datos.claveIdempotencia})`;
    });
    return filas[0] ?? null;
  }

  async anularSaldo(
    hashSesion: string,
    empresaId: number,
    saldoId: number,
    motivo: string,
  ): Promise<ResultadoAnular | null> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<{ resultado: ResultadoAnular | null }[]>`
        SELECT public.anular_saldo_suscripcion(${hashSesion}, ${empresaId}::integer,
          ${saldoId}::integer, ${motivo}) AS "resultado"`;
    });
    return filas[0]?.resultado ?? null;
  }

  async periodoPorCobrar(empresaId: number, fechaPago: string): Promise<PeriodoPorCobrar | null> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<PeriodoPorCobrar[]>`
        SELECT s."id" AS "suscripcionId", x."desde"::text AS "periodoDesde",
               x."hasta"::text AS "periodoHasta", x."ciclo_nuevo" AS "cicloNuevo"
        FROM public."suscripciones" s
        CROSS JOIN LATERAL public.periodo_por_cobrar(s."id", ${fechaPago}::text::date) x
        WHERE s."empresa_id" = ${empresaId}::integer AND s."cerrada_en" IS NULL`;
    });
    return filas[0] ?? null;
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
  ): Promise<CobroAnulado | null> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<CobroAnulado[]>`
        SELECT "resultado", "suspendida"
        FROM public.anular_cobro_suscripcion(${hashSesion}, ${empresaId}::integer,
          ${cobroId}::integer, ${motivo})`;
    });
    return filas[0] ?? null;
  }

  async programarAvisos(): Promise<void> {
    await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw`SELECT public.programar_avisos_suscripcion()`;
    });
  }

  async cerrarTerminaciones(): Promise<number> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<{ cerradas: number }[]>`
        SELECT public.cerrar_terminaciones_programadas() AS "cerradas"`;
    });
    return filas[0]?.cerradas ?? 0;
  }

  async suspenderPorImpago(): Promise<number> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<{ suspendidas: number }[]>`
        SELECT public.suspender_empresas_por_impago() AS "suspendidas"`;
    });
    return filas[0]?.suspendidas ?? 0;
  }
}
