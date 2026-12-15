import { Injectable } from '@nestjs/common';
import type { PropositoCodigoCuenta } from '../../generated/prisma/client';
import type { Transaccion } from '../seguridad.repository';

export interface CodigoPendiente {
  id: number;
  codigoHash: string;
  intentos: number;
  vigente: boolean;
  clienteId: number | null;
  correo: string | null;
}

export interface DestinoReclamo {
  clienteId: number;
  correo: string;
}

@Injectable()
export class CodigosCuentaRepository {
  async invalidarPendientes(
    tx: Transaccion,
    empresaId: number,
    usuarioId: number,
    proposito: PropositoCodigoCuenta,
  ): Promise<void> {
    await tx.$executeRaw`
      UPDATE codigos_verificacion_cuenta SET invalidado_en = now(), actualizado_en = now()
      WHERE empresa_id = ${empresaId} AND usuario_id = ${usuarioId}
        AND proposito = ${proposito}::proposito_codigo_cuenta
        AND usado_en IS NULL AND invalidado_en IS NULL`;
  }

  async emitir(
    tx: Transaccion,
    empresaId: number,
    usuarioId: number,
    proposito: PropositoCodigoCuenta,
    codigoHash: string,
    vigenciaMs: number,
    reclamo: DestinoReclamo | null = null,
  ): Promise<void> {
    await this.invalidarPendientes(tx, empresaId, usuarioId, proposito);
    await tx.$executeRaw`
      INSERT INTO codigos_verificacion_cuenta
        (empresa_id, usuario_id, proposito, codigo_hash, cliente_id, correo, creado_en, vence_en)
      VALUES (${empresaId}, ${usuarioId}, ${proposito}::proposito_codigo_cuenta, ${codigoHash},
        ${reclamo?.clienteId ?? null}, ${reclamo?.correo ?? null}, now(),
        now() + ${vigenciaMs}::int * interval '1 millisecond')`;
  }

  async bloquearPendiente(
    tx: Transaccion,
    empresaId: number,
    usuarioId: number,
    proposito: PropositoCodigoCuenta,
  ): Promise<CodigoPendiente | null> {
    const filas = await tx.$queryRaw<CodigoPendiente[]>`
      SELECT id, codigo_hash AS "codigoHash", intentos, vence_en > now() AS vigente,
        cliente_id AS "clienteId", correo
      FROM codigos_verificacion_cuenta
      WHERE empresa_id = ${empresaId} AND usuario_id = ${usuarioId}
        AND proposito = ${proposito}::proposito_codigo_cuenta
        AND usado_en IS NULL AND invalidado_en IS NULL
      FOR UPDATE`;
    return filas[0] ?? null;
  }

  async clientePendiente(
    tx: Transaccion,
    empresaId: number,
    usuarioId: number,
    proposito: PropositoCodigoCuenta,
  ): Promise<number | null> {
    const filas = await tx.$queryRaw<{ clienteId: number | null }[]>`
      SELECT cliente_id AS "clienteId" FROM codigos_verificacion_cuenta
      WHERE empresa_id = ${empresaId} AND usuario_id = ${usuarioId}
        AND proposito = ${proposito}::proposito_codigo_cuenta
        AND usado_en IS NULL AND invalidado_en IS NULL`;
    return filas[0]?.clienteId ?? null;
  }

  async registrarIntentoFallido(tx: Transaccion, id: number, agotado: boolean): Promise<void> {
    await tx.$executeRaw`
      UPDATE codigos_verificacion_cuenta
      SET intentos = intentos + 1,
        invalidado_en = CASE WHEN ${agotado} THEN now() ELSE invalidado_en END,
        actualizado_en = now()
      WHERE id = ${id}`;
  }

  async usar(tx: Transaccion, id: number): Promise<void> {
    await tx.$executeRaw`
      UPDATE codigos_verificacion_cuenta SET usado_en = now(), actualizado_en = now()
      WHERE id = ${id} AND usado_en IS NULL AND invalidado_en IS NULL`;
  }
}
