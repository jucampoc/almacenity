import { Injectable } from '@nestjs/common';
import { empresaExigida } from '../../comun/contexto/contexto-peticion';
import {
  bloquearVariantesPorId,
  type Transaccion,
  type VarianteBloqueada,
} from '../movimientos/movimientos.repository';

@Injectable()
export class ReservasRepository {
  bloquearVariantes(tx: Transaccion, ids: number[]): Promise<VarianteBloqueada[]> {
    return bloquearVariantesPorId(tx, ids);
  }

  async actualizarReservado(
    tx: Transaccion,
    varianteId: number,
    stockReservado: number,
  ): Promise<void> {
    await tx.variante.update({
      where: { id: varianteId, empresaId: empresaExigida() },
      data: { stockReservado },
    });
  }
}
