import type { RolPredeterminado } from '@almacenity/tipos';
import type { ClaseUsuario, Prisma } from '../src/generated/prisma/client';

export type RolDeSemilla = RolPredeterminado | 'desarrollador';

export const CLASE_POR_ROL: Record<RolDeSemilla, ClaseUsuario> = {
  desarrollador: 'desarrollador',
  dueno: 'dueno',
  encargada: 'empleado',
  empacador: 'empleado',
  distribuidor: 'empleado',
  cliente: 'cliente',
};

export interface AsignacionRol {
  clase: ClaseUsuario;
  rolId: number | null;
}

export async function asignacionPredeterminada(
  tx: Prisma.TransactionClient,
  empresaId: number,
  rol: RolDeSemilla,
): Promise<AsignacionRol> {
  if (rol === 'desarrollador') {
    return { clase: 'desarrollador', rolId: null };
  }
  const predeterminado = await tx.rolEmpresa.findFirst({
    where: { empresaId, predeterminado: true, rolOrigen: rol },
    select: { id: true },
  });
  if (!predeterminado) {
    throw new Error(`La empresa ${empresaId} no tiene el rol predeterminado ${rol}`);
  }
  return { clase: CLASE_POR_ROL[rol], rolId: predeterminado.id };
}
