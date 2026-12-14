import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { Transaccion } from '../seguridad.repository';

export interface AutorizacionVigente {
  id: number;
  version: string;
  otorgadaEn: Date;
}

export interface PerfilDePromociones {
  id: number;
  activo: boolean;
}

@Injectable()
export class PromocionesRepository {
  constructor(private readonly prisma: PrismaService) {}

  enEmpresa<T>(operacion: (tx: Transaccion) => Promise<T>): Promise<T> {
    return this.prisma.enEmpresa(operacion);
  }

  async perfil(
    tx: Transaccion,
    empresaId: number,
    usuarioId: number,
  ): Promise<PerfilDePromociones | null> {
    const filas = await tx.$queryRaw<PerfilDePromociones[]>`
      SELECT id, activo FROM clientes
      WHERE empresa_id = ${empresaId} AND usuario_id = ${usuarioId}
      FOR UPDATE`;
    return filas[0] ?? null;
  }

  async vigente(
    tx: Transaccion,
    empresaId: number,
    clienteId: number,
  ): Promise<AutorizacionVigente | null> {
    const filas = await tx.$queryRaw<AutorizacionVigente[]>`
      SELECT id, version, otorgada_en AS "otorgadaEn"
      FROM autorizaciones_promociones
      WHERE empresa_id = ${empresaId} AND cliente_id = ${clienteId} AND canal = 'correo'
        AND retirada_en IS NULL
      FOR UPDATE`;
    return filas[0] ?? null;
  }

  async autorizar(
    tx: Transaccion,
    empresaId: number,
    usuarioId: number,
    clienteId: number,
    version: string,
  ): Promise<void> {
    await tx.$executeRaw`
      INSERT INTO autorizaciones_promociones (empresa_id, usuario_id, cliente_id, canal, version)
      VALUES (${empresaId}, ${usuarioId}, ${clienteId}, 'correo', ${version})`;
  }

  async retirar(tx: Transaccion, id: number): Promise<void> {
    await tx.$executeRaw`
      UPDATE autorizaciones_promociones SET retirada_en = now(), actualizado_en = now()
      WHERE id = ${id} AND retirada_en IS NULL`;
  }

  async destinatario(empresaId: number, clienteId: number): Promise<string | null> {
    const filas = await this.prisma.enEmpresaDeSesion(empresaId, function (tx) {
      return tx.$queryRaw<{ correo: string }[]>`
        SELECT u.correo
        FROM autorizaciones_promociones a
        JOIN clientes c ON c.empresa_id = a.empresa_id AND c.id = a.cliente_id
          AND c.usuario_id = a.usuario_id AND c.activo
        JOIN usuarios u ON u.empresa_id = a.empresa_id AND u.id = a.usuario_id
          AND u.activo AND u.correo_verificado_en IS NOT NULL
        WHERE a.empresa_id = ${empresaId} AND a.cliente_id = ${clienteId} AND a.canal = 'correo'
          AND a.retirada_en IS NULL`;
    });
    return filas[0]?.correo ?? null;
  }
}
