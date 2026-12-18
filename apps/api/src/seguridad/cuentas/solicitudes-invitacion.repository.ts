import { Injectable } from '@nestjs/common';
import type { ClaseUsuario } from '@almacenity/tipos';
import { empresaExigida } from '../../comun/contexto/contexto-peticion';
import type { Transaccion } from '../seguridad.repository';

export type AlcanceSolicitud = 'empresa' | 'tienda';

export interface NuevaSolicitudInvitacion {
  alcance: AlcanceSolicitud;
  nombre: string;
  correoEnmascarado: string;
  rolId: number;
  solicitadaPor: number;
  venceEn: Date;
}

export interface SolicitudBloqueada {
  id: string;
  alcance: AlcanceSolicitud;
  usuarioId: number | null;
  anulada: boolean;
}

export interface FilaSolicitudInvitacion {
  id: string;
  nombre: string;
  correoEnmascarado: string;
  rolId: number | null;
  rolNombre: string | null;
  rolClase: ClaseUsuario | null;
  solicitadaPor: string | null;
  solicitadaEn: Date;
  venceEn: Date;
  reintentos: number;
  anuladaEn: Date | null;
  corregida: boolean;
}

function alcancesVisibles(alcance: AlcanceSolicitud): string[] {
  return alcance === 'empresa' ? ['empresa', 'tienda'] : ['tienda'];
}

@Injectable()
export class SolicitudesInvitacionRepository {
  async crear(tx: Transaccion, datos: NuevaSolicitudInvitacion): Promise<string> {
    const filas = await tx.$queryRaw<{ id: string }[]>`
      INSERT INTO solicitudes_invitacion
        (empresa_id, alcance, nombre, correo_enmascarado, rol_id, solicitada_por, vence_en)
      VALUES (${empresaExigida()}, ${datos.alcance}::alcance_solicitud_invitacion, ${datos.nombre},
        ${datos.correoEnmascarado}, ${datos.rolId}, ${datos.solicitadaPor}, ${datos.venceEn})
      RETURNING id::text AS id`;
    return filas[0].id;
  }

  async bloquear(
    tx: Transaccion,
    id: string,
    alcance: AlcanceSolicitud | null,
  ): Promise<SolicitudBloqueada | null> {
    const visibles = alcance === null ? ['empresa', 'tienda'] : alcancesVisibles(alcance);
    const filas = await tx.$queryRaw<SolicitudBloqueada[]>`
      SELECT id::text AS id, alcance::text AS alcance, usuario_id AS "usuarioId",
        anulada_en IS NOT NULL AS anulada
      FROM solicitudes_invitacion
      WHERE empresa_id = ${empresaExigida()} AND id = ${id}::uuid
        AND alcance::text = ANY (${visibles}::text[])
      FOR UPDATE`;
    return filas[0] ?? null;
  }

  async consultar(tx: Transaccion, id: string): Promise<SolicitudBloqueada | null> {
    const filas = await tx.$queryRaw<SolicitudBloqueada[]>`
      SELECT id::text AS id, alcance::text AS alcance, usuario_id AS "usuarioId",
        anulada_en IS NOT NULL AS anulada
      FROM solicitudes_invitacion
      WHERE empresa_id = ${empresaExigida()} AND id = ${id}::uuid`;
    return filas[0] ?? null;
  }

  async enlazada(tx: Transaccion, usuarioId: number): Promise<SolicitudBloqueada | null> {
    const filas = await tx.$queryRaw<SolicitudBloqueada[]>`
      SELECT id::text AS id, alcance::text AS alcance, usuario_id AS "usuarioId",
        anulada_en IS NOT NULL AS anulada
      FROM solicitudes_invitacion
      WHERE empresa_id = ${empresaExigida()} AND usuario_id = ${usuarioId}`;
    return filas[0] ?? null;
  }

  async reintentar(tx: Transaccion, id: string, venceEn: Date): Promise<void> {
    await tx.$executeRaw`
      UPDATE solicitudes_invitacion SET vence_en = ${venceEn}, reintentos = reintentos + 1
      WHERE empresa_id = ${empresaExigida()} AND id = ${id}::uuid AND anulada_en IS NULL`;
  }

  async anular(tx: Transaccion, id: string, actor: number, corregida: boolean): Promise<void> {
    await tx.$executeRaw`
      UPDATE solicitudes_invitacion
      SET anulada_en = now(), anulada_por = ${actor}, corregida = ${corregida}, usuario_id = NULL
      WHERE empresa_id = ${empresaExigida()} AND id = ${id}::uuid AND anulada_en IS NULL`;
  }

  async enlazar(tx: Transaccion, id: string, usuarioId: number): Promise<void> {
    const empresaId = empresaExigida();
    await tx.$executeRaw`
      UPDATE solicitudes_invitacion SET usuario_id = NULL
      WHERE empresa_id = ${empresaId} AND usuario_id = ${usuarioId} AND id <> ${id}::uuid`;
    await tx.$executeRaw`
      UPDATE solicitudes_invitacion SET usuario_id = ${usuarioId}
      WHERE empresa_id = ${empresaId} AND id = ${id}::uuid AND anulada_en IS NULL`;
  }

  async listar(
    tx: Transaccion,
    alcance: AlcanceSolicitud,
    desplazamiento: number,
    tamano: number,
  ): Promise<{ filas: FilaSolicitudInvitacion[]; total: number }> {
    const empresaId = empresaExigida();
    const visibles = alcancesVisibles(alcance);
    const total = await tx.$queryRaw<{ total: number }[]>`
      SELECT count(*)::int AS total FROM solicitudes_invitacion
      WHERE empresa_id = ${empresaId} AND alcance::text = ANY (${visibles}::text[])`;
    const filas = await tx.$queryRaw<FilaSolicitudInvitacion[]>`
      SELECT s.id::text AS id, s.nombre, s.correo_enmascarado AS "correoEnmascarado",
        s.rol_id AS "rolId", r.nombre AS "rolNombre", r.clase::text AS "rolClase", u.nombre AS "solicitadaPor",
        s.solicitada_en AS "solicitadaEn", s.vence_en AS "venceEn", s.reintentos,
        s.anulada_en AS "anuladaEn", s.corregida
      FROM solicitudes_invitacion s
      LEFT JOIN roles r ON r.empresa_id = s.empresa_id AND r.id = s.rol_id
      LEFT JOIN usuarios u ON u.empresa_id = s.empresa_id AND u.id = s.solicitada_por
      WHERE s.empresa_id = ${empresaId} AND s.alcance::text = ANY (${visibles}::text[])
      ORDER BY s.solicitada_en DESC, s.id
      LIMIT ${tamano} OFFSET ${desplazamiento}`;
    return { filas, total: total[0]?.total ?? 0 };
  }
}
