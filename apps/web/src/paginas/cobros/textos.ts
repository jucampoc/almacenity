import type {
  CuadreRegistrado,
  MedioPago,
  RespuestaConfirmarTransferencia,
  RespuestaRegistrarPago,
} from '@almacenity/tipos';
import { formatearPesos } from '../../utilidades/formato';

export const MENSAJE_MONTO_INVALIDO = 'Escribe un monto válido, con máximo 2 decimales';
export const MENSAJE_MONTO_CERO = 'El monto debe ser mayor que 0';
export const MENSAJE_MEDIO_OBLIGATORIO = 'Elige el medio de pago';

export const ETIQUETAS_MEDIO: Record<MedioPago, string> = {
  efectivo: 'Efectivo',
  transferencia: 'Transferencia',
};

export function mensajeMontoExcedido(disponible: number): string {
  return `El monto no puede superar lo disponible (${formatearPesos(disponible)})`;
}

export function mensajeCobroRegistrado(respuesta: RespuestaRegistrarPago): string {
  const medio = ETIQUETAS_MEDIO[respuesta.pago.medio].toLowerCase();
  return `Cobro de ${formatearPesos(respuesta.pago.monto)} en ${medio} registrado en la factura #${respuesta.factura.numero}. Queda pendiente de confirmación.`;
}

export function mensajeTransferenciaConfirmada(respuesta: RespuestaConfirmarTransferencia): string {
  const base = `Transferencia de ${formatearPesos(respuesta.pago.monto)} confirmada en la factura #${respuesta.factura.numero}.`;
  return respuesta.factura.estado === 'pagada'
    ? `${base} La factura quedó pagada.`
    : `${base} Saldo actual: ${formatearPesos(respuesta.factura.saldo)}.`;
}

export function describirDiferencia(diferencia: number): string {
  if (diferencia < 0) {
    return `faltante de ${formatearPesos(-diferencia)}`;
  }
  if (diferencia > 0) {
    return `sobrante de ${formatearPesos(diferencia)}`;
  }
  return 'sin diferencia';
}

export function mensajeCuadreRegistrado(cuadre: CuadreRegistrado): string {
  const pagos = cuadre.cantidadPagos === 1 ? '1 pago' : `${cuadre.cantidadPagos} pagos`;
  return `Cuadre de ${cuadre.repartidor.nombre} registrado: ${pagos}, esperado ${formatearPesos(cuadre.montoEsperado)}, entregado ${formatearPesos(cuadre.montoEntregado)}, ${describirDiferencia(cuadre.diferencia)}.`;
}

export function mensajeCuadreFallido(nombre: string, mensajes: string[]): string {
  return `No se pudo registrar el cuadre de ${nombre}: ${mensajes.join(' ')}`;
}
