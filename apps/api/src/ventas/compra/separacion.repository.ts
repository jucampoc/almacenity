import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { Transaccion } from '../../seguridad/seguridad.repository';

export interface CuentaVinculada {
  correo: string | null;
  correoVerificadoEn: Date | null;
  clienteId: number | null;
}

export interface SolicitudVigente {
  id: number;
  solicitadaEn: Date;
  confirmadaEn: Date | null;
  retiradaEn: Date | null;
}

@Injectable()
export class SeparacionRepository {
  constructor(private readonly prisma: PrismaService) {}

  enEmpresa<T>(empresaId: number, operacion: (tx: Transaccion) => Promise<T>): Promise<T> {
    return this.prisma.enEmpresaDeSesion(empresaId, operacion);
  }

  async bloquearCuenta(
    tx: Transaccion,
    empresaId: number,
    usuarioId: number,
  ): Promise<CuentaVinculada | null> {
    const filas = await tx.$queryRaw<Omit<CuentaVinculada, 'clienteId'>[]>`
      SELECT correo, correo_verificado_en AS "correoVerificadoEn" FROM usuarios
      WHERE empresa_id = ${empresaId} AND id = ${usuarioId} AND clase = 'cliente' AND activo
      FOR NO KEY UPDATE`;
    if (!filas[0]) {
      return null;
    }
    const perfiles = await tx.$queryRaw<{ id: number }[]>`
      SELECT id FROM clientes WHERE empresa_id = ${empresaId} AND usuario_id = ${usuarioId}
      FOR UPDATE`;
    return { ...filas[0], clienteId: perfiles[0]?.id ?? null };
  }

  async perfilDeCuenta(
    tx: Transaccion,
    empresaId: number,
    usuarioId: number,
  ): Promise<number | null> {
    const filas = await tx.$queryRaw<{ id: number }[]>`
      SELECT id FROM clientes WHERE empresa_id = ${empresaId} AND usuario_id = ${usuarioId}`;
    return filas[0]?.id ?? null;
  }

  async solicitudVigente(
    tx: Transaccion,
    empresaId: number,
    usuarioId: number,
    clienteId: number,
  ): Promise<SolicitudVigente | null> {
    const filas = await tx.$queryRaw<SolicitudVigente[]>`
      SELECT s.id, s.creado_en AS "solicitadaEn", s.confirmada_en AS "confirmadaEn",
        s.retirada_en AS "retiradaEn"
      FROM solicitudes_separacion_perfil s
      JOIN clientes c ON c.empresa_id = s.empresa_id AND c.id = s.cliente_id
      WHERE s.empresa_id = ${empresaId} AND s.usuario_id = ${usuarioId}
        AND s.cliente_id = ${clienteId}
        AND (c.vinculo_separado_en IS NULL OR c.vinculo_separado_en < s.creado_en)
      ORDER BY s.id DESC
      LIMIT 1`;
    return filas[0] && !filas[0].retiradaEn ? filas[0] : null;
  }

  async registrar(
    tx: Transaccion,
    empresaId: number,
    usuarioId: number,
    clienteId: number,
    conFactor: boolean,
  ): Promise<void> {
    await tx.$executeRaw`
      INSERT INTO solicitudes_separacion_perfil
        (empresa_id, usuario_id, cliente_id, factor_verificado, reautenticada_en, creado_en)
      VALUES (${empresaId}, ${usuarioId}, ${clienteId}, ${conFactor}, now(), now())`;
  }

  async confirmar(tx: Transaccion, id: number): Promise<void> {
    await tx.$executeRaw`
      UPDATE solicitudes_separacion_perfil SET confirmada_en = now(), actualizado_en = now()
      WHERE id = ${id} AND confirmada_en IS NULL`;
  }

  async retirar(tx: Transaccion, id: number, usuarioId: number): Promise<void> {
    await tx.$executeRaw`
      UPDATE solicitudes_separacion_perfil
      SET retirada_en = now(), retirada_por = ${usuarioId}, actualizado_en = now()
      WHERE id = ${id} AND usuario_id = ${usuarioId} AND retirada_en IS NULL`;
  }
}
