import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { Transaccion } from '../seguridad.repository';

export interface AutorizacionVigente {
  id: number;
  version: string;
  otorgadaEn: Date;
}

@Injectable()
export class PromocionesRepository {
  constructor(private readonly prisma: PrismaService) {}

  enEmpresa<T>(operacion: (tx: Transaccion) => Promise<T>): Promise<T> {
    return this.prisma.enEmpresa(operacion);
  }

  async vigente(tx: Transaccion, usuarioId: number): Promise<AutorizacionVigente | null> {
    const filas = await tx.$queryRaw<AutorizacionVigente[]>`
      SELECT id, version, otorgada_en AS "otorgadaEn"
      FROM autorizaciones_promociones
      WHERE usuario_id = ${usuarioId} AND canal = 'correo' AND retirada_en IS NULL
      FOR UPDATE`;
    return filas[0] ?? null;
  }

  async autorizar(tx: Transaccion, empresaId: number, usuarioId: number, version: string) {
    await tx.$executeRaw`
      INSERT INTO autorizaciones_promociones (empresa_id, usuario_id, canal, version)
      VALUES (${empresaId}, ${usuarioId}, 'correo', ${version})`;
  }

  async retirar(tx: Transaccion, id: number): Promise<void> {
    await tx.$executeRaw`
      UPDATE autorizaciones_promociones SET retirada_en = now(), actualizado_en = now()
      WHERE id = ${id} AND retirada_en IS NULL`;
  }
}
