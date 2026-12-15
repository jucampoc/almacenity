import { Injectable } from '@nestjs/common';
import type {
  DecisionAprobacion,
  EstadoCorreccionVinculo,
  ImpedimentoSeparacion,
} from '@almacenity/tipos';
import { ConexionPlataformaService } from '../conexion/conexion-plataforma.service';
import type { ResultadoDecision } from '../reclamos/reclamos-plataforma.repository';

export interface FiltroCorrecciones {
  id?: number;
  reclamoId?: number;
  estado?: EstadoCorreccionVinculo;
  limite: number;
  salto: number;
}

export interface FilaCorreccion {
  id: number;
  reclamoId: number;
  empresa: string;
  estado: EstadoCorreccionVinculo;
  motivo: string;
  evidenciaTipo: 'codigo_correo_contacto';
  evidenciaEn: Date;
  requiereSegundaAprobacion: boolean;
  propuestaPor: string;
  propuestaEn: Date;
  propia: boolean;
  impedimento: ImpedimentoSeparacion | null;
  aprobacion: DecisionAprobacion | null;
  motivoAprobacion: string | null;
  aprobacionPor: string | null;
  aprobacionEn: Date | null;
  total: number;
}

export interface CorreccionRegistrada {
  resultado: ResultadoDecision;
  impedimento: ImpedimentoSeparacion | null;
  correccion: number | null;
  estado: EstadoCorreccionVinculo | null;
}

@Injectable()
export class CorreccionesVinculoRepository {
  constructor(private readonly conexion: ConexionPlataformaService) {}

  listar(hashSesion: string, filtro: FiltroCorrecciones): Promise<FilaCorreccion[]> {
    return this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<FilaCorreccion[]>`
        SELECT "id", "reclamo_id" AS "reclamoId", "empresa", "estado", "motivo",
          "evidencia_tipo" AS "evidenciaTipo", "evidencia_en" AS "evidenciaEn",
          "requiere_segunda_aprobacion" AS "requiereSegundaAprobacion",
          "propuesta_por" AS "propuestaPor", "propuesta_en" AS "propuestaEn", "propia",
          "impedimento", "aprobacion", "motivo_aprobacion" AS "motivoAprobacion",
          "aprobacion_por" AS "aprobacionPor", "aprobacion_en" AS "aprobacionEn", "total"
        FROM public.consultar_correcciones_vinculo_operador(${hashSesion},
          ${filtro.id ?? null}::integer, ${filtro.reclamoId ?? null}::integer,
          ${filtro.estado ?? null}::text, ${filtro.limite}::integer, ${filtro.salto}::integer)`;
    });
  }

  async proponer(
    hashSesion: string,
    reclamoId: number,
    evidenciaId: number,
    motivo: string,
  ): Promise<CorreccionRegistrada | null> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<CorreccionRegistrada[]>`
        SELECT "resultado", "impedimento", "correccion", "estado"
        FROM public.proponer_correccion_vinculo_operador(${hashSesion}, ${reclamoId}::integer,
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
