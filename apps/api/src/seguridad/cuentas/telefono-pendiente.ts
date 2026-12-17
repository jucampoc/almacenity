import type { Transaccion } from '../../prisma/prisma.service';

export async function telefonoDeCuentaActivada(
  tx: Transaccion,
  empresaId: number,
  telefono: string,
): Promise<boolean> {
  const filas = await tx.$queryRaw<{ id: number }[]>`
    SELECT id FROM usuarios
    WHERE empresa_id = ${empresaId} AND telefono = ${telefono} AND activada_en IS NOT NULL
    LIMIT 1`;
  return filas.length > 0;
}

export async function liberarTelefonoDePendientes(
  tx: Transaccion,
  empresaId: number,
  telefono: string,
): Promise<void> {
  await tx.$executeRaw`
    UPDATE usuarios SET telefono = NULL, actualizado_en = now()
    WHERE empresa_id = ${empresaId} AND telefono = ${telefono} AND activada_en IS NULL`;
}
