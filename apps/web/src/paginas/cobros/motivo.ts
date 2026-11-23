import type { CuotaReferenciaCobro } from '@almacenity/tipos';
import { aCentavos } from '../../carrito/lineas';
import { interpretarMonto } from '../../utilidades/montos';

export const MAXIMO_MOTIVO = 500;

export function exigeMotivo(monto: string, referencia: CuotaReferenciaCobro | null): boolean {
  if (!referencia) {
    return false;
  }
  const valor = interpretarMonto(monto);
  if (valor === null) {
    return false;
  }
  const centavos = aCentavos(valor);
  return centavos > 0 && centavos < aCentavos(referencia.porCobrar);
}
