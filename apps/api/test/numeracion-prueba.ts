import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import type { Transaccion } from './../src/prisma/prisma.service';
import { siguienteNumero } from './../src/ventas/numeracion';

export function numeroPedidoNuevo(
  cliente: Transaccion,
  empresaId: number = EMPRESA_INICIAL_ID,
): Promise<number> {
  return siguienteNumero(cliente, 'pedidos', empresaId);
}

export function numeroFacturaNueva(
  cliente: Transaccion,
  empresaId: number = EMPRESA_INICIAL_ID,
): Promise<number> {
  return siguienteNumero(cliente, 'facturas', empresaId);
}
