import type {
  DetalleFacturaInterna,
  FacturaPedidoCliente,
  ResumenFacturaListado,
} from '@almacenity/tipos';
import { diasEntre, fechaEnZona } from '../../comun/fechas/zona-horaria';
import { estadoDelPago } from '../../finanzas/excepciones/reglas-excepciones';
import type { EstadoFactura, FormaPago, Prisma } from '../../generated/prisma/client';
import type { FacturaDetallada, FacturaListada } from './facturas.repository';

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

export function aDetalleFacturaInterna(factura: FacturaDetallada): DetalleFacturaInterna {
  return {
    ...aFacturaPedidoCliente(factura),
    cliente: { id: factura.pedido.cliente.id, nombre: factura.pedido.cliente.nombre },
    pedido: { numero: factura.pedido.numero, estado: factura.pedido.estado },
    lineas: factura.pedido.detalles.map(function (detalle) {
      const producto = detalle.variante.producto;
      return {
        varianteId: detalle.varianteId,
        codigo: producto.codigo,
        producto: producto.nombre,
        variante: producto.manejaVariantes ? detalle.variante.nombre : null,
        codigoVariante: detalle.variante.codigo,
        cantidad: detalle.cantidad,
        precioUnitario: detalle.precioUnitario.toNumber(),
        subtotal: detalle.precioUnitario.times(detalle.cantidad).toNumber(),
      };
    }),
    pagos: factura.pagos.map(function (pago) {
      return {
        id: pago.id,
        monto: pago.monto.toNumber(),
        medio: pago.medio,
        fecha: pago.fecha.toISOString(),
        recibidoPor: { id: pago.recibidoPor.id, nombre: pago.recibidoPor.nombre },
        estado: estadoDelPago(pago),
        excepcion: pago.excepcion,
      };
    }),
  };
}
