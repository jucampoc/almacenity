import type { FacturaPedidoCliente, ResumenFacturaListado } from '@almacenity/tipos';
import { diasEntre, fechaEnZona } from '../../comun/fechas/zona-horaria';
import type { EstadoFactura, FormaPago, Prisma } from '../../generated/prisma/client';
import type { FacturaListada } from './facturas.repository';

export interface DatosFactura {
  numero: number;
  fecha: Date;
  formaPago: FormaPago;
  fechaVencimiento: Date | null;
  total: Prisma.Decimal;
  saldo: Prisma.Decimal;
  estado: EstadoFactura;
}

export function plazoDeFactura(fecha: Date, fechaVencimiento: Date | null): number | null {
  return fechaVencimiento === null
    ? null
    : diasEntre(fechaEnZona(fecha), fechaEnZona(fechaVencimiento));
}

export function aFacturaPedidoCliente(factura: DatosFactura): FacturaPedidoCliente {
  return {
    numero: factura.numero,
    fecha: factura.fecha.toISOString(),
    formaPago: factura.formaPago,
    plazoDias: plazoDeFactura(factura.fecha, factura.fechaVencimiento),
    fechaVencimiento: factura.fechaVencimiento ? factura.fechaVencimiento.toISOString() : null,
    total: factura.total.toNumber(),
    saldo: factura.saldo.toNumber(),
    estado: factura.estado,
  };
}

export function aResumenFacturaListado(factura: FacturaListada): ResumenFacturaListado {
  return {
    ...aFacturaPedidoCliente(factura),
    cliente: { id: factura.pedido.cliente.id, nombre: factura.pedido.cliente.nombre },
    pedido: { numero: factura.pedido.numero },
  };
}
