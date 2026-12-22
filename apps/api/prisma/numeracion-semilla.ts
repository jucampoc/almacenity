import { EMPRESA_INICIAL_ID } from '../src/comun/contexto/contexto-peticion';
import type { Prisma } from '../src/generated/prisma/client';

export type DocumentoSemilla = 'pedidos' | 'facturas';

export async function siguienteNumeroSemilla(
  tx: Prisma.TransactionClient,
  documento: DocumentoSemilla,
  empresaId = EMPRESA_INICIAL_ID,
): Promise<number> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${documento}.numero`}::text, ${empresaId}::bigint))`;
  const where = { empresaId };
  const resultado =
    documento === 'pedidos'
      ? await tx.pedido.aggregate({ where, _max: { numero: true } })
      : await tx.factura.aggregate({ where, _max: { numero: true } });
  return (resultado._max.numero ?? 0) + 1;
}
