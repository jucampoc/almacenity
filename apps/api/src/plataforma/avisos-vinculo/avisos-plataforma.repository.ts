import { Injectable } from '@nestjs/common';
import type {
  AvisoEnRevision,
  AvisoVinculo,
  MotivoRevisionAviso,
  ResultadoCierreAviso,
} from '@almacenity/tipos';
import { ConexionPlataformaService } from '../conexion/conexion-plataforma.service';

export interface OrigenAvisos {
  correccionId?: number;
  reclamoId?: number;
}

export interface FilaAviso extends Omit<
  AvisoVinculo,
  | 'proximoIntentoEn'
  | 'resueltoEn'
  | 'reenvioDisponibleEn'
  | 'plazoProveedorEn'
  | 'reanudadoEn'
  | 'entregaConsultable'
> {
  proximoIntentoEn: Date | null;
  resueltoEn: Date | null;
  reenvioDisponibleEn: Date | null;
  plazoProveedorEn: Date | null;
  reanudadoEn: Date | null;
  ambitoIntento: string | null;
}

export interface FilaAvisoEnRevision extends Omit<
  AvisoEnRevision,
  'revisionDesde' | 'plazoProveedorEn' | 'reenvioDisponibleEn'
> {
  revisionDesde: Date;
  plazoProveedorEn: Date | null;
  reenvioDisponibleEn: Date | null;
  total: number;
}

export interface SolicitudReenvioRegistrable {
  id: number;
  generacion: number;
  motivo: string;
  ambito: string;
  aceptaDuplicado: boolean;
}

export interface ReenvioRegistrado {
  resultado:
    | 'registrada'
    | 'reautenticacion'
    | 'invalida'
    | 'inexistente'
    | 'estado'
    | 'sin_correo'
    | 'plazo'
    | 'limite'
    | 'incierto';
  generacion: number | null;
}

export interface CierrePreparado {
  resultado: 'lista' | 'reautenticacion' | 'inexistente' | 'estado';
  identificador: string | null;
  ambito: string | null;
}

export interface CierreRegistrable {
  id: number;
  generacion: number;
  resultado: ResultadoCierreAviso;
  motivo: string;
}

export type ResultadoCierre =
  'registrada' | 'reautenticacion' | 'invalida' | 'inexistente' | 'estado';

@Injectable()
export class AvisosPlataformaRepository {
  constructor(private readonly conexion: ConexionPlataformaService) {}

  listar(hashSesion: string, origen: OrigenAvisos, ambito: string): Promise<FilaAviso[]> {
    return this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<FilaAviso[]>`
        SELECT "id", "tipo", "generacion", "estado", "intentos", "fallo",
          "proximo_intento_en" AS "proximoIntentoEn", "resuelto_en" AS "resueltoEn", "reenvios",
          "destinatario_verificado" AS "destinatarioVerificado",
          "reenvio_disponible_en" AS "reenvioDisponibleEn",
          "plazo_proveedor_en" AS "plazoProveedorEn", "motivo_revision" AS "motivoRevision",
          "ultimo_intento" AS "ultimoIntento", "cierre", "reanudado_en" AS "reanudadoEn",
          "ambito_intento" AS "ambitoIntento"
        FROM public.avisos_vinculo_operador(${hashSesion}, ${origen.correccionId ?? null}::integer,
          ${origen.reclamoId ?? null}::integer)
        JOIN public.condiciones_reenvio_aviso_operador(${hashSesion},
          ${origen.correccionId ?? null}::integer, ${origen.reclamoId ?? null}::integer) USING ("id")
        JOIN public.revision_avisos_operador(${hashSesion}, ${origen.correccionId ?? null}::integer,
          ${origen.reclamoId ?? null}::integer, ${ambito}) USING ("id")
        JOIN public.resoluciones_avisos_operador(${hashSesion},
          ${origen.correccionId ?? null}::integer, ${origen.reclamoId ?? null}::integer) USING ("id")
        ORDER BY "id"`;
    });
  }

  enRevision(
    hashSesion: string,
    motivo: MotivoRevisionAviso | null,
    ambito: string,
    desplazamiento: number,
    limite: number,
  ): Promise<FilaAvisoEnRevision[]> {
    return this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<FilaAvisoEnRevision[]>`
        SELECT "id", "empresa", "tipo", "correccion_id" AS "correccionId",
          "reclamo_id" AS "reclamoId", "generacion", "intentos",
          "revision_desde" AS "revisionDesde", "motivo_revision" AS "motivoRevision",
          "plazo_proveedor_en" AS "plazoProveedorEn", "ultimo_intento" AS "ultimoIntento",
          "destinatario_verificado" AS "destinatarioVerificado",
          "reenvio_disponible_en" AS "reenvioDisponibleEn", "total"
        FROM public.avisos_en_revision_operador(${hashSesion}, ${motivo}::text, ${ambito},
          ${desplazamiento}::integer, ${limite}::integer)
        ORDER BY "revision_desde", "id"`;
    });
  }

  async prepararCierre(
    hashSesion: string,
    id: number,
    generacion: number,
  ): Promise<CierrePreparado | null> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<CierrePreparado[]>`
        SELECT "resultado", "identificador", "ambito"
        FROM public.preparar_cierre_aviso_operador(${hashSesion}, ${id}::integer,
          ${generacion}::integer)`;
    });
    return filas[0] ?? null;
  }

  async cerrar(hashSesion: string, cierre: CierreRegistrable): Promise<ResultadoCierre | null> {
    const evidencia = cierre.resultado === 'entrega_confirmada' ? 'estado_proveedor' : null;
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<{ resultado: ResultadoCierre }[]>`
        SELECT "resultado"
        FROM public.cerrar_aviso_incierto_operador(${hashSesion}, ${cierre.id}::integer,
          ${cierre.generacion}::integer, ${cierre.motivo}::text, ${evidencia}::text)`;
    });
    return filas[0]?.resultado ?? null;
  }

  async reenviar(
    hashSesion: string,
    solicitud: SolicitudReenvioRegistrable,
  ): Promise<ReenvioRegistrado | null> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<ReenvioRegistrado[]>`
        SELECT "resultado", "generacion"
        FROM public.reenviar_aviso_revisado_operador(${hashSesion}, ${solicitud.id}::integer,
          ${solicitud.generacion}::integer, ${solicitud.motivo}::text, ${solicitud.ambito},
          ${solicitud.aceptaDuplicado}::boolean)`;
    });
    return filas[0] ?? null;
  }
}
