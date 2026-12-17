import { Injectable } from '@nestjs/common';
import type { PropositoEnlaceCuenta } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type { Transaccion } from '../seguridad.repository';

export interface CuentaBloqueada {
  id: number;
  correo: string | null;
  correoVerificadoEn: Date | null;
  activo: boolean;
  activadaEn: Date | null;
}

export interface EnlaceBloqueado {
  id: number;
  usuarioId: number;
  proposito: PropositoEnlaceCuenta;
  correo: string;
  usadoEn: Date | null;
  invalidadoEn: Date | null;
  vencido: boolean;
}

export interface DatosEnlaceNuevo {
  empresaId: number;
  usuarioId: number;
  proposito: PropositoEnlaceCuenta;
  correo: string;
  tokenHash: string;
}

@Injectable()
export class EnlacesCuentaRepository {
  constructor(private readonly prisma: PrismaService) {}

  enTransaccion<T>(
    tx: Transaccion | undefined,
    operacion: (tx: Transaccion) => Promise<T>,
  ): Promise<T> {
    return this.prisma.conTransaccion(tx, operacion);
  }

  async bloquearCuenta(
    tx: Transaccion,
    empresaId: number,
    usuarioId: number,
  ): Promise<CuentaBloqueada | null> {
    const filas = await tx.$queryRaw<CuentaBloqueada[]>`
      SELECT id, correo, correo_verificado_en AS "correoVerificadoEn", activo,
        activada_en AS "activadaEn"
      FROM usuarios
      WHERE id = ${usuarioId} AND empresa_id = ${empresaId}
      FOR UPDATE`;
    return filas[0] ?? null;
  }

  async correoEnUso(
    tx: Transaccion,
    empresaId: number,
    correo: string,
    exceptoUsuarioId: number,
  ): Promise<boolean> {
    const filas = await tx.$queryRaw<{ id: number }[]>`
      SELECT id FROM usuarios
      WHERE empresa_id = ${empresaId} AND lower(btrim(correo)) = ${correo} AND id <> ${exceptoUsuarioId}
      UNION ALL
      SELECT usuario_id FROM correos_recuperacion_cuenta
      WHERE empresa_id = ${empresaId} AND usuario_id = ${exceptoUsuarioId} AND correo = ${correo}
        AND verificado_en IS NOT NULL AND (vigente_hasta IS NULL OR now() < vigente_hasta)
      LIMIT 1`;
    return filas.length > 0;
  }

  async invalidarPendientes(
    tx: Transaccion,
    empresaId: number,
    usuarioId: number,
    proposito: PropositoEnlaceCuenta,
  ): Promise<void> {
    await tx.$executeRaw`
      UPDATE enlaces_cuenta SET invalidado_en = now(), actualizado_en = now()
      WHERE empresa_id = ${empresaId} AND usuario_id = ${usuarioId}
        AND proposito = ${proposito}::proposito_enlace_cuenta
        AND usado_en IS NULL AND invalidado_en IS NULL`;
  }

  async insertar(tx: Transaccion, datos: DatosEnlaceNuevo): Promise<{ venceEn: Date }> {
    const filas = await tx.$queryRaw<{ venceEn: Date }[]>`
      INSERT INTO enlaces_cuenta
        (empresa_id, usuario_id, proposito, correo, token_hash, creado_en, vence_en, actualizado_en)
      VALUES (${datos.empresaId}, ${datos.usuarioId}, ${datos.proposito}::proposito_enlace_cuenta,
        ${datos.correo}, ${datos.tokenHash}, now(),
        now() + vigencia_enlace_cuenta(${datos.proposito}::proposito_enlace_cuenta), now())
      RETURNING vence_en AS "venceEn"`;
    return filas[0];
  }

  async bloquearPorHash(
    tx: Transaccion,
    empresaId: number,
    tokenHash: string,
  ): Promise<EnlaceBloqueado | null> {
    const filas = await tx.$queryRaw<EnlaceBloqueado[]>`
      SELECT id, usuario_id AS "usuarioId", proposito::text AS "proposito", correo,
             usado_en AS "usadoEn", invalidado_en AS "invalidadoEn", vence_en <= now() AS "vencido"
      FROM enlaces_cuenta
      WHERE token_hash = ${tokenHash} AND empresa_id = ${empresaId}
      FOR UPDATE`;
    return filas[0] ?? null;
  }

  correoDeEnlace(
    empresaId: number,
    proposito: PropositoEnlaceCuenta,
    tokenHash: string,
  ): Promise<string | null> {
    return this.prisma.enEmpresaDeSesion(empresaId, async function (tx) {
      const enlace = await tx.enlaceCuenta.findFirst({
        where: { empresaId, proposito, tokenHash },
        select: { correo: true },
      });
      return enlace?.correo ?? null;
    });
  }

  async marcarUsado(tx: Transaccion, id: number): Promise<void> {
    await tx.$executeRaw`
      UPDATE enlaces_cuenta SET usado_en = now(), actualizado_en = now() WHERE id = ${id}`;
  }

  async marcarInvalidado(tx: Transaccion, id: number): Promise<void> {
    await tx.$executeRaw`
      UPDATE enlaces_cuenta SET invalidado_en = now(), actualizado_en = now() WHERE id = ${id}`;
  }

  async verificarCorreo(tx: Transaccion, empresaId: number, usuarioId: number): Promise<void> {
    await tx.$executeRaw`
      UPDATE usuarios SET correo_verificado_en = now(), actualizado_en = now()
      WHERE id = ${usuarioId} AND empresa_id = ${empresaId} AND correo_verificado_en IS NULL`;
  }

  async cambiarCorreoVerificado(
    tx: Transaccion,
    empresaId: number,
    usuarioId: number,
    correo: string,
  ): Promise<void> {
    await tx.$executeRaw`
      UPDATE usuarios SET correo = ${correo}, correo_verificado_en = now(), actualizado_en = now()
      WHERE id = ${usuarioId} AND empresa_id = ${empresaId}`;
  }
}
