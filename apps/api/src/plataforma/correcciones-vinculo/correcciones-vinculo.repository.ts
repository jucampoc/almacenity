import { Injectable } from '@nestjs/common';
import type {
  AvisoCorreccion,
  DecisionAprobacion,
  EstadoCorreccionVinculo,
  EstadoSolicitudSeparacion,
  ImpedimentoCorreccion,
  ImpedimentoSeparacion,
  OperacionCorreccionVinculo,
} from '@almacenity/tipos';
import { ConexionPlataformaService } from '../conexion/conexion-plataforma.service';
import type { ResultadoDecision } from '../reclamos/reclamos-plataforma.repository';

export interface FiltroCorrecciones {
  id?: number;
  reclamoId?: number;
  solicitudId?: number;
  operacion?: OperacionCorreccionVinculo;
  estado?: EstadoCorreccionVinculo;
  limite: number;
  salto: number;
}

export interface FiltroSolicitudes {
  id?: number;
  estado?: EstadoSolicitudSeparacion;
  limite: number;
  salto: number;
}

export interface FilaSolicitud {
  id: number;
  empresa: string;
  estado: EstadoSolicitudSeparacion;
  solicitadaEn: Date;
  reautenticadaEn: Date;
  confirmadaEn: Date | null;
  retiradaEn: Date | null;
  conFactor: boolean;
  conPedidos: boolean;
  impedimento: ImpedimentoSeparacion | null;
  total: number;
}

export interface FilaCorreccion {
  id: number;
  operacion: OperacionCorreccionVinculo;
  reclamoId: number | null;
  solicitudId: number | null;
  empresa: string;
  estado: EstadoCorreccionVinculo;
  motivo: string;
  evidenciaTipo: 'codigo_correo_contacto' | null;
  evidenciaEn: Date | null;
  solicitadaEn: Date | null;
  reautenticadaEn: Date | null;
  confirmadaEn: Date | null;
  requiereSegundaAprobacion: boolean;
  propuestaPor: string;
  propuestaEn: Date;
  propia: boolean;
  impedimento: ImpedimentoCorreccion | null;
  aprobacion: DecisionAprobacion | null;
  motivoAprobacion: string | null;
  aprobacionPor: string | null;
  aprobacionEn: Date | null;
  total: number;
}

export interface FilaAviso extends Omit<AvisoCorreccion, 'resueltoEn'> {
  resueltoEn: Date | null;
}

export interface CorreccionRegistrada {
  resultado: ResultadoDecision;
  impedimento: ImpedimentoCorreccion | null;
  correccion: number | null;
  estado: EstadoCorreccionVinculo | null;
}

@Injectable()
export class CorreccionesVinculoRepository {
  constructor(private readonly conexion: ConexionPlataformaService) {}

  listar(hashSesion: string, filtro: FiltroCorrecciones): Promise<FilaCorreccion[]> {
    return this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<FilaCorreccion[]>`
        SELECT "id", "operacion", "reclamo_id" AS "reclamoId", "solicitud_id" AS "solicitudId",
          "empresa", "estado", "motivo", "evidencia_tipo" AS "evidenciaTipo",
          "evidencia_en" AS "evidenciaEn", "solicitada_en" AS "solicitadaEn",
          "reautenticada_en" AS "reautenticadaEn", "confirmada_en" AS "confirmadaEn",
          "requiere_segunda_aprobacion" AS "requiereSegundaAprobacion",
          "propuesta_por" AS "propuestaPor", "propuesta_en" AS "propuestaEn", "propia",
          "impedimento", "aprobacion", "motivo_aprobacion" AS "motivoAprobacion",
          "aprobacion_por" AS "aprobacionPor", "aprobacion_en" AS "aprobacionEn", "total"
        FROM public.consultar_correcciones_vinculo_operador(${hashSesion},
          ${filtro.id ?? null}::integer, ${filtro.reclamoId ?? null}::integer,
          ${filtro.solicitudId ?? null}::integer, ${filtro.operacion ?? null}::text,
          ${filtro.estado ?? null}::text, ${filtro.limite}::integer, ${filtro.salto}::integer)`;
    });
  }

  avisos(hashSesion: string, id: number): Promise<FilaAviso[]> {
    return this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<FilaAviso[]>`
        SELECT "tipo", "estado", "intentos", "fallo", "resuelto_en" AS "resueltoEn"
        FROM public.avisos_correccion_operador(${hashSesion}, ${id}::integer)`;
    });
  }

  solicitudes(hashSesion: string, filtro: FiltroSolicitudes): Promise<FilaSolicitud[]> {
    return this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<FilaSolicitud[]>`
        SELECT "id", "empresa", "estado", "solicitada_en" AS "solicitadaEn",
          "reautenticada_en" AS "reautenticadaEn", "confirmada_en" AS "confirmadaEn",
          "retirada_en" AS "retiradaEn", "con_factor" AS "conFactor",
          "con_pedidos" AS "conPedidos", "impedimento", "total"
        FROM public.consultar_solicitudes_separacion_operador(${hashSesion},
          ${filtro.id ?? null}::integer, ${filtro.estado ?? null}::text,
          ${filtro.limite}::integer, ${filtro.salto}::integer)`;
    });
  }

  async separar(
    hashSesion: string,
    solicitudId: number,
    motivo: string,
  ): Promise<CorreccionRegistrada | null> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<CorreccionRegistrada[]>`
        SELECT "resultado", "impedimento", "correccion", "estado"
        FROM public.proponer_separacion_perfil_operador(${hashSesion}, ${solicitudId}::integer,
          ${motivo}::text)`;
    });
    return filas[0] ?? null;
  }

  async revincular(
    hashSesion: string,
    reclamoId: number,
    evidenciaId: number,
    motivo: string,
  ): Promise<CorreccionRegistrada | null> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<CorreccionRegistrada[]>`
        SELECT "resultado", "impedimento", "correccion", "estado"
        FROM public.proponer_revinculacion_operador(${hashSesion}, ${reclamoId}::integer,
          ${evidenciaId}::integer, ${motivo}::text)`;
    });
    return filas[0] ?? null;
  }

  async aprobar(
    hashSesion: string,
    id: number,
    decision: DecisionAprobacion,
    motivo: string,
  ): Promise<CorreccionRegistrada | null> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<CorreccionRegistrada[]>`
        SELECT "resultado", "impedimento", "correccion", "estado"
        FROM public.aprobar_correccion_vinculo_operador(${hashSesion}, ${id}::integer,
          ${decision}::text, ${motivo}::text)`;
    });
    return filas[0] ?? null;
  }
}
