import { Injectable } from '@nestjs/common';
import type {
  DecisionAprobacion,
  DecisionRevisionRecuperacion,
  EstadoRecuperacion,
  ImpedimentoRecuperacion,
  PerfilRecuperacion,
} from '@almacenity/tipos';
import { ConexionPlataformaService } from '../conexion/conexion-plataforma.service';

export interface FilaRecuperacion {
  id: number;
  empresa: string;
  perfil: PerfilRecuperacion | null;
  estado: EstadoRecuperacion;
  impedimento: ImpedimentoRecuperacion | null;
  demostradaEn: Date;
}

export interface FilaDetalleRecuperacion extends FilaRecuperacion {
  solicitadaEn: Date;
  correoEnmascarado: string;
  contactoVerificadoEn: Date;
  codigoGuardadoEn: Date | null;
  completadaEn: Date | null;
  enlaceVenceEn: Date | null;
  revision: DecisionRevisionRecuperacion | null;
  motivoRevision: string | null;
  revisadaPor: string | null;
  revisadaEn: Date | null;
  revisionPropia: boolean | null;
  aprobacion: DecisionAprobacion | null;
  motivoAprobacion: string | null;
  aprobacionPor: string | null;
  aprobacionEn: Date | null;
}

export interface DecisionRecuperacionRegistrada {
  resultado:
    | 'registrada'
    | 'reautenticacion'
    | 'inexistente'
    | 'invalida'
    | 'estado'
    | 'impedimento'
    | 'misma_persona';
  impedimento: ImpedimentoRecuperacion | null;
  estado: EstadoRecuperacion | null;
}

export interface AprobacionRegistrada extends DecisionRecuperacionRegistrada {
  venceEn: Date | null;
  codigoEmpresa: string | null;
  correoDestino: string | null;
}

@Injectable()
export class RecuperacionesPlataformaRepository {
  constructor(private readonly conexion: ConexionPlataformaService) {}

  listar(
    hashSesion: string,
    estado: EstadoRecuperacion | null,
    limite: number,
    salto: number,
  ): Promise<(FilaRecuperacion & { total: number })[]> {
    return this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<(FilaRecuperacion & { total: number })[]>`
        SELECT "id", "empresa", "perfil", "estado", "impedimento",
          "demostrada_en" AS "demostradaEn", "total"
        FROM public.consultar_recuperaciones_operador(${hashSesion}, ${estado}::text,
          ${limite}::integer, ${salto}::integer)`;
    });
  }

  async detalle(hashSesion: string, id: number): Promise<FilaDetalleRecuperacion | null> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<FilaDetalleRecuperacion[]>`
        SELECT "id", "empresa", "perfil", "estado", "impedimento", "solicitada_en" AS "solicitadaEn",
          "correo_enmascarado" AS "correoEnmascarado",
          "contacto_verificado_en" AS "contactoVerificadoEn",
          "contacto_demostrado_en" AS "demostradaEn", "codigo_guardado_en" AS "codigoGuardadoEn",
          "completada_en" AS "completadaEn", "enlace_vence_en" AS "enlaceVenceEn", "revision",
          "motivo_revision" AS "motivoRevision", "revisada_por" AS "revisadaPor",
          "revisada_en" AS "revisadaEn", "revision_propia" AS "revisionPropia", "aprobacion",
          "motivo_aprobacion" AS "motivoAprobacion", "aprobacion_por" AS "aprobacionPor",
          "aprobacion_en" AS "aprobacionEn"
        FROM public.consultar_recuperacion_operador(${hashSesion}, ${id}::integer)`;
    });
    return filas[0] ?? null;
  }

  async revisar(
    hashSesion: string,
    id: number,
    decision: DecisionRevisionRecuperacion,
    motivo: string,
  ): Promise<DecisionRecuperacionRegistrada | null> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<DecisionRecuperacionRegistrada[]>`
        SELECT "resultado", "impedimento", "estado"
        FROM public.revisar_recuperacion_operador(${hashSesion}, ${id}::integer, ${decision}::text,
          ${motivo}::text)`;
    });
    return filas[0] ?? null;
  }

  async aprobar(
    hashSesion: string,
    id: number,
    decision: DecisionAprobacion,
    motivo: string,
    tokenHash: string | null,
  ): Promise<AprobacionRegistrada | null> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<AprobacionRegistrada[]>`
        SELECT "resultado", "impedimento", "estado", "vence_en" AS "venceEn",
          "codigo_empresa" AS "codigoEmpresa", "correo_destino" AS "correoDestino"
        FROM public.aprobar_recuperacion_operador(${hashSesion}, ${id}::integer, ${decision}::text,
          ${motivo}::text, ${tokenHash}::text)`;
    });
    return filas[0] ?? null;
  }
}
