import type {
  CuotaReferenciaCobro,
  EstadoPagoRegistrado,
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

export const ETIQUETAS_ESTADO_PAGO: Record<EstadoPagoRegistrado, string> = {
  pendiente: 'Pendiente',
  confirmado: 'Confirmado',
  cuadrado: 'Cuadrado',
};

export const MENSAJE_NOTA_LARGA = 'La nota no puede tener más de 500 caracteres';
export const MENSAJE_MOTIVO_OBLIGATORIO =
  'Indica el motivo: el monto es menor que lo que falta por cobrar de la cuota';
export const MENSAJE_MOTIVO_LARGO = 'El motivo no puede tener más de 500 caracteres';

export function describirReferenciaMotivo(referencia: CuotaReferenciaCobro): string {
  return `Falta por cobrar ${formatearPesos(referencia.porCobrar)} de la cuota ${referencia.numero}. Explica por qué se paga menos.`;
}

export const CONSECUENCIAS_MEDIO: Record<MedioPago, string> = {
  efectivo:
    'El efectivo queda registrado a tu nombre y confirmado. El saldo de la factura baja al registrarlo.',
  transferencia:
    'La transferencia queda pendiente de confirmación. El saldo de la factura baja cuando se confirme.',
};

function estadoDelCobro(respuesta: RespuestaRegistrarPago): string {
  return respuesta.pago.medio === 'efectivo'
    ? 'Quedó confirmado a tu nombre y el saldo de la factura ya bajó.'
    : 'Queda pendiente de confirmación.';
}

export function mensajeCobroEnFactura(respuesta: RespuestaRegistrarPago): string {
  const medio = ETIQUETAS_MEDIO[respuesta.pago.medio].toLowerCase();
  return `Cobro de ${formatearPesos(respuesta.pago.monto)} en ${medio} registrado en la factura #${respuesta.factura.numero}. ${estadoDelCobro(respuesta)}`;
}

export function mensajeMontoExcedido(disponible: number): string {
  return `El monto no puede superar lo disponible (${formatearPesos(disponible)})`;
}

export function mensajeCobroRegistrado(respuesta: RespuestaRegistrarPago): string {
  const medio = ETIQUETAS_MEDIO[respuesta.pago.medio].toLowerCase();
  return `Cobro de ${formatearPesos(respuesta.pago.monto)} en ${medio} registrado en la factura #${respuesta.factura.numero}. ${estadoDelCobro(respuesta)}`;
}

export function mensajeTransferenciaConfirmada(respuesta: RespuestaConfirmarTransferencia): string {
  const base = `Transferencia de ${formatearPesos(respuesta.pago.monto)} confirmada en la factura #${respuesta.factura.numero}.`;
  return respuesta.factura.estado === 'pagada'
    ? `${base} La factura quedó pagada.`
    : `${base} Saldo actual: ${formatearPesos(respuesta.factura.saldo)}.`;
}
