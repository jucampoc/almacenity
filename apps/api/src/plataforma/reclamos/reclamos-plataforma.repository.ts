import { Injectable } from '@nestjs/common';
import type {
  AutorCambioContacto,
  AvisoVinculo,
  DecisionAprobacion,
  DecisionRevision,
  EstadoCasoReclamo,
  ImpedimentoVinculo,
  MotivoCasoReclamo,
  ViaReclamo,
} from '@almacenity/tipos';
import { ConexionPlataformaService } from '../conexion/conexion-plataforma.service';

export interface FilaCaso {
  id: number;
  empresa: string;
  via: ViaReclamo;
  motivo: MotivoCasoReclamo;
  estado: EstadoCasoReclamo;
  conEvidencia: boolean;
  creadoEn: Date;
  total: number;
}

export interface FilaDetalle {
  id: number;
  empresa: string;
  via: ViaReclamo;
  motivo: MotivoCasoReclamo;
  estado: EstadoCasoReclamo;
  creadoEn: Date;
  correoEnmascarado: string | null;
  evidenciaId: number | null;
  evidenciaTipo: 'codigo_correo_contacto' | null;
  evidenciaEn: Date | null;
  contactoVigente: boolean;
  perfilDeOtraCuenta: boolean;
  cuentaConPerfil: boolean;
  perfilConPedidos: boolean;
  impedimento: ImpedimentoVinculo | null;
  revisionId: number | null;
  revisionPropia: boolean | null;
}

export interface FilaRevision {
  id: number;
  decision: DecisionRevision;
  motivo: string;
  evidenciaTipo: 'codigo_correo_contacto' | null;
  evidenciaEn: Date | null;
  requiereSegundaAprobacion: boolean;
  revisadaPor: string;
  revisadaEn: Date;
  aprobacion: DecisionAprobacion | null;
  motivoAprobacion: string | null;
  aprobacionPor: string | null;
  aprobacionEn: Date | null;
}

export interface FilaCambioContacto {
  id: number;
  autor: AutorCambioContacto;
  anterior: string | null;
  nuevo: string | null;
  duranteReclamo: boolean;
  cambiadoEn: Date;
}

export interface FilaAviso extends Omit<AvisoVinculo, 'resueltoEn'> {
  resueltoEn: Date | null;
}

export interface FilaRechazo {
  id: number;
  huella: string | null;
  versionClave: number | null;
  operacion: string;
  creadoEn: Date;
  total: number;
}

export type ResultadoDecision =
  | 'registrada'
  | 'reautenticacion'
  | 'inexistente'
  | 'invalida'
  | 'estado'
  | 'evidencia'
  | 'impedimento'
  | 'misma_persona';

export interface DecisionRegistrada {
  resultado: ResultadoDecision;
  impedimento: ImpedimentoVinculo | null;
  estado: EstadoCasoReclamo | null;
}

@Injectable()
export class ReclamosPlataformaRepository {
  constructor(private readonly conexion: ConexionPlataformaService) {}

  listar(
    hashSesion: string,
    estado: EstadoCasoReclamo | null,
    limite: number,
    salto: number,
  ): Promise<FilaCaso[]> {
    return this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<FilaCaso[]>`
        SELECT "id", "empresa", "via", "motivo", "estado", "con_evidencia" AS "conEvidencia",
          "creado_en" AS "creadoEn", "total"
        FROM public.consultar_reclamos_operador(${hashSesion}, ${estado}::text, ${limite}::integer,
          ${salto}::integer)`;
    });
  }

  async detalle(hashSesion: string, id: number): Promise<FilaDetalle | null> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<FilaDetalle[]>`
        SELECT "id", "empresa", "via", "motivo", "estado", "creado_en" AS "creadoEn",
          "correo_enmascarado" AS "correoEnmascarado", "evidencia_id" AS "evidenciaId",
          "evidencia_tipo" AS "evidenciaTipo", "evidencia_en" AS "evidenciaEn",
          "contacto_vigente" AS "contactoVigente", "perfil_de_otra_cuenta" AS "perfilDeOtraCuenta",
          "cuenta_con_perfil" AS "cuentaConPerfil", "historiales_distintos" AS "perfilConPedidos",
          "impedimento", "revision_id" AS "revisionId", "revision_propia" AS "revisionPropia"
        FROM public.consultar_reclamo_operador(${hashSesion}, ${id}::integer)`;
    });
    return filas[0] ?? null;
  }

  historial(hashSesion: string, id: number): Promise<FilaRevision[]> {
    return this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<FilaRevision[]>`
        SELECT "id", "decision", "motivo", "evidencia_tipo" AS "evidenciaTipo",
          "evidencia_en" AS "evidenciaEn", "requiere_segunda_aprobacion" AS "requiereSegundaAprobacion",
          "revisada_por" AS "revisadaPor", "revisada_en" AS "revisadaEn", "aprobacion",
          "motivo_aprobacion" AS "motivoAprobacion", "aprobacion_por" AS "aprobacionPor",
          "aprobacion_en" AS "aprobacionEn"
        FROM public.historial_reclamo_operador(${hashSesion}, ${id}::integer)`;
    });
  }

  cambiosContacto(hashSesion: string, id: number): Promise<FilaCambioContacto[]> {
    return this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<FilaCambioContacto[]>`
        SELECT "id", "autor", "anterior", "nuevo", "durante_reclamo" AS "duranteReclamo",
          "cambiado_en" AS "cambiadoEn"
        FROM public.cambios_contacto_reclamo_operador(${hashSesion}, ${id}::integer)`;
    });
  }

  avisos(hashSesion: string, id: number): Promise<FilaAviso[]> {
    return this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<FilaAviso[]>`
        SELECT "tipo", "estado", "intentos", "fallo", "resuelto_en" AS "resueltoEn"
        FROM public.avisos_reclamo_operador(${hashSesion}, ${id}::integer)`;
    });
  }

  async revisar(
    hashSesion: string,
    id: number,
    decision: DecisionRevision,
    motivo: string,
    evidenciaId: number | null,
  ): Promise<DecisionRegistrada | null> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<DecisionRegistrada[]>`
        SELECT "resultado", "impedimento", "estado"
        FROM public.revisar_reclamo_operador(${hashSesion}, ${id}::integer, ${decision}::text,
          ${motivo}::text, ${evidenciaId}::integer)`;
    });
    return filas[0] ?? null;
  }

  async aprobar(
    hashSesion: string,
    id: number,
    revisionId: number,
    decision: DecisionAprobacion,
    motivo: string,
  ): Promise<DecisionRegistrada | null> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<DecisionRegistrada[]>`
        SELECT "resultado", "impedimento", "estado"
        FROM public.aprobar_reclamo_operador(${hashSesion}, ${id}::integer, ${revisionId}::integer,
          ${decision}::text, ${motivo}::text)`;
    });
    return filas[0] ?? null;
  }

  rechazos(
    hashSesion: string,
    empresaId: number,
    limite: number,
    salto: number,
  ): Promise<FilaRechazo[]> {
    return this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<FilaRechazo[]>`
        SELECT "id", "huella", "version_clave" AS "versionClave", "operacion",
          "creado_en" AS "creadoEn", "total"
        FROM public.consultar_rechazos_telefono_operador(${hashSesion}, ${empresaId}::integer,
          ${limite}::integer, ${salto}::integer)`;
    });
  }
}
