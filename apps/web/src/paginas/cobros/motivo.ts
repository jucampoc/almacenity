import type { CuotaReferenciaCobro } from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import { aCentavos } from '../../carrito/lineas';
import { interpretarMonto } from '../../utilidades/montos';

export const MAXIMO_MOTIVO = 500;
const ESTADO_SOLICITUD_INVALIDA = 400;
const PATRON_MOTIVO_OBLIGATORIO =
  /^El pago es menor que lo que falta por cobrar de la cuota \d+ \(.+\); indica el motivo$/;

export function esErrorMotivoObligatorio(error: unknown): boolean {
  return (
    error instanceof ErrorApi &&
    error.estado === ESTADO_SOLICITUD_INVALIDA &&
    error.mensajes.some(function (mensaje) {
      return PATRON_MOTIVO_OBLIGATORIO.test(mensaje);
    })
  );
}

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
