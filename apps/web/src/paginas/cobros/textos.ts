import type {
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
