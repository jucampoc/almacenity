import { Injectable } from '@nestjs/common';
import type { ClaseUsuario, ImpedimentoIndependencia } from '@almacenity/tipos';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type { Transaccion } from '../seguridad.repository';

export interface CuentaRecuperacion {
  empresaId: number;
  usuarioId: number;
}

export interface CuentaBloqueada {
  clase: ClaseUsuario;
  correo: string | null;
}

export interface CorreoVigente {
  id: number;
  correo: string;
  verificadoEn: Date;
  disponibleDesde: Date;
  vigenteHasta: Date | null;
}

export interface CorreoPendiente {
  id: number;
  correo: string;
  reemplazaId: number | null;
}

export interface CorreoAdmisible {
  correo: string;
  clase: ClaseUsuario;
  permisos: string[];
}

const VIGENTE = Prisma.sql`c.verificado_en IS NOT NULL
  AND (c.vigente_hasta IS NULL OR now() < c.vigente_hasta)`;

export interface CondicionCorreo {
  administradorUnico: boolean;
  impedimento: ImpedimentoIndependencia | null;
  recuperacionPendiente: boolean;
}

export async function condicionDeCorreo(
  tx: Transaccion,
  usuarioId: number,
  correo: string,
): Promise<CondicionCorreo> {
  const [condicion] = await tx.$queryRaw<CondicionCorreo[]>`
    SELECT "administrador_unico" AS "administradorUnico", "impedimento",
      "recuperacion_pendiente" AS "recuperacionPendiente"
    FROM public.condicion_correo_recuperacion(${usuarioId}::integer, ${correo}::text)`;
  return condicion;
}

export function rechazadaPorIndependencia(error: unknown): boolean {
  return error instanceof Error && error.message.includes('correos_recuperacion_independencia');
}

export async function direccionesDeAviso(
  tx: Transaccion,
  { empresaId, usuarioId }: CuentaRecuperacion,
): Promise<string[]> {
  const filas = await tx.$queryRaw<{ correo: string }[]>`
    SELECT lower(btrim(correo)) AS correo FROM usuarios
    WHERE empresa_id = ${empresaId} AND id = ${usuarioId} AND correo IS NOT NULL
      AND correo_verificado_en IS NOT NULL
    UNION
    SELECT c.correo FROM correos_recuperacion_cuenta c
    WHERE c.empresa_id = ${empresaId} AND c.usuario_id = ${usuarioId} AND ${VIGENTE}`;
  return filas.map(function (fila) {
    return fila.correo;
  });
}

@Injectable()
export class CorreosRecuperacionRepository {
  constructor(private readonly prisma: PrismaService) {}

  enEmpresa<T>(empresaId: number, operacion: (tx: Transaccion) => Promise<T>): Promise<T> {
    return this.prisma.enEmpresaDeSesion(empresaId, operacion);
  }

  async bloquearCuenta(
    tx: Transaccion,
    { empresaId, usuarioId }: CuentaRecuperacion,
  ): Promise<CuentaBloqueada | null> {
    const filas = await tx.$queryRaw<CuentaBloqueada[]>`
      SELECT clase::text AS clase, lower(btrim(correo)) AS correo FROM usuarios
      WHERE empresa_id = ${empresaId} AND id = ${usuarioId} AND activo
      FOR UPDATE`;
    return filas[0] ?? null;
  }

  vigentes(
    tx: Transaccion,
    { empresaId, usuarioId }: CuentaRecuperacion,
  ): Promise<CorreoVigente[]> {
    return tx.$queryRaw<CorreoVigente[]>`
      SELECT c.id, c.correo, c.verificado_en AS "verificadoEn",
        c.disponible_desde AS "disponibleDesde", c.vigente_hasta AS "vigenteHasta"
      FROM correos_recuperacion_cuenta c
      WHERE c.empresa_id = ${empresaId} AND c.usuario_id = ${usuarioId} AND ${VIGENTE}
      ORDER BY c.id`;
  }

  async pendiente(
    tx: Transaccion,
    { empresaId, usuarioId }: CuentaRecuperacion,
  ): Promise<CorreoPendiente | null> {
    const filas = await tx.$queryRaw<CorreoPendiente[]>`
      SELECT id, correo, reemplaza_id AS "reemplazaId" FROM correos_recuperacion_cuenta
      WHERE empresa_id = ${empresaId} AND usuario_id = ${usuarioId}
        AND verificado_en IS NULL AND anulado_en IS NULL`;
    return filas[0] ?? null;
  }

  async vencimientoCodigo(
    tx: Transaccion,
    { empresaId, usuarioId }: CuentaRecuperacion,
  ): Promise<Date | null> {
    const filas = await tx.$queryRaw<{ venceEn: Date }[]>`
      SELECT vence_en AS "venceEn" FROM codigos_verificacion_cuenta
      WHERE empresa_id = ${empresaId} AND usuario_id = ${usuarioId}
        AND proposito = 'correo_recuperacion' AND usado_en IS NULL AND invalidado_en IS NULL
        AND now() < vence_en`;
    return filas[0]?.venceEn ?? null;
  }

  async registrarPendiente(
    tx: Transaccion,
    { empresaId, usuarioId }: CuentaRecuperacion,
    correo: string,
    reemplazaId: number | null,
    factorVerificado: boolean,
  ): Promise<void> {
    await tx.$executeRaw`
      UPDATE correos_recuperacion_cuenta SET anulado_en = now(), actualizado_en = now()
      WHERE empresa_id = ${empresaId} AND usuario_id = ${usuarioId}
        AND verificado_en IS NULL AND anulado_en IS NULL`;
    await tx.$executeRaw`
      INSERT INTO correos_recuperacion_cuenta
        (empresa_id, usuario_id, correo, reemplaza_id, factor_verificado)
      VALUES (${empresaId}, ${usuarioId}, ${correo}, ${reemplazaId}, ${factorVerificado})`;
  }

  async verificar(
    tx: Transaccion,
    { empresaId, usuarioId }: CuentaRecuperacion,
    { id, reemplazaId }: CorreoPendiente,
  ): Promise<void> {
    await tx.$executeRaw`
      UPDATE correos_recuperacion_cuenta SET verificado_en = now(), actualizado_en = now()
      WHERE empresa_id = ${empresaId} AND usuario_id = ${usuarioId} AND id = ${id}`;
    if (reemplazaId === null) {
      return;
    }
    await tx.$executeRaw`
      UPDATE correos_recuperacion_cuenta c
      SET reemplazado_por_id = ${id}, actualizado_en = now()
      WHERE c.empresa_id = ${empresaId} AND c.usuario_id = ${usuarioId} AND ${VIGENTE}
        AND (c.id = ${reemplazaId} OR c.reemplazado_por_id = ${reemplazaId})`;
  }

  admisible(
    { empresaId, usuarioId }: CuentaRecuperacion,
    correoId: number,
    solicitadaEn: Date,
  ): Promise<CorreoAdmisible | null> {
    return this.prisma.enEmpresaDeSesion(empresaId, async function (tx) {
      const filas = await tx.$queryRaw<CorreoAdmisible[]>`
        SELECT c.correo, u.clase::text AS clase,
          ARRAY(SELECT rp.permiso FROM rol_permisos rp
            WHERE rp.empresa_id = u.empresa_id AND rp.rol_id = u.rol_id) AS permisos
        FROM correos_recuperacion_cuenta c
        JOIN usuarios u ON u.empresa_id = c.empresa_id AND u.id = c.usuario_id
        WHERE c.empresa_id = ${empresaId} AND c.usuario_id = ${usuarioId} AND c.id = ${correoId}
          AND ${VIGENTE} AND c.disponible_desde <= now() AND c.disponible_desde <= ${solicitadaEn}
          AND u.activo AND u.clase IN ('dueno', 'empleado')
          AND c.correo IS DISTINCT FROM lower(btrim(u.correo))`;
      return filas[0] ?? null;
    });
  }
}
