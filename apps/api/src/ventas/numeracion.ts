import { Prisma } from '../generated/prisma/client';
import type { Transaccion } from '../prisma/prisma.service';

export type DocumentoNumerado = 'pedidos' | 'facturas';

const CONSULTAS: Record<DocumentoNumerado, Prisma.Sql> = {
  pedidos: Prisma.sql`SELECT (COALESCE(MAX(numero), 0) + 1)::int AS siguiente FROM pedidos`,
  facturas: Prisma.sql`SELECT (COALESCE(MAX(numero), 0) + 1)::int AS siguiente FROM facturas`,
};

export async function bloquearNumeracion(
  tx: Transaccion,
  documento: DocumentoNumerado,
  empresaId: number,
): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${documento}.numero`}::text, ${empresaId}::bigint))`;
}

export async function siguienteNumero(
  tx: Transaccion,
  documento: DocumentoNumerado,
  empresaId: number,
): Promise<number> {
  await bloquearNumeracion(tx, documento, empresaId);
  const filas = await tx.$queryRaw<{ siguiente: number }[]>`
    ${CONSULTAS[documento]} WHERE empresa_id = ${empresaId}`;
  return filas[0].siguiente;
}
