import type {
  DetalleFacturaInterna,
  FacturaPedidoCliente,
  PlanCuotasConCalendario,
  CuotaReferenciaCobro,
  MedioPago,
  PlanCuotasConEstado,
  ResumenFacturaListado,
} from '@almacenity/tipos';
import { diasEntre, fechaEnZona } from '../../comun/fechas/zona-horaria';
import { estadoDelPago } from '../../finanzas/excepciones/reglas-excepciones';
import type {
  EstadoFactura,
  FormaPago,
  PeriodicidadCuotas,
  Prisma,
} from '../../generated/prisma/client';
import {
  calcularCuotas,
  calcularEstadoDeCuotas,
  fechaInicioDeCuotas,
  type CuotaPersistida,
  type MovimientosDeCuotas,
} from './cuotas';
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

export interface DatosPlanCuotas {
  periodicidadCuotas: PeriodicidadCuotas | null;
  numeroCuotas: number | null;
  fechaInicioCuotas: Date | null;
  total: Prisma.Decimal;
}

export function aPlanCuotas(factura: DatosPlanCuotas): PlanCuotasConCalendario | null {
  if (
    factura.periodicidadCuotas === null ||
    factura.numeroCuotas === null ||
    factura.fechaInicioCuotas === null
  ) {
    return null;
  }
  const plan = {
    periodicidad: factura.periodicidadCuotas,
    numeroCuotas: factura.numeroCuotas,
    fechaInicio: fechaInicioDeCuotas(factura.fechaInicioCuotas),
  };
  return {
    ...plan,
    cuotas: calcularCuotas(plan, factura.total).map(function (cuota) {
      return {
        numero: cuota.numero,
        fecha: cuota.fecha,
        vencimiento: cuota.vencimiento.toISOString(),
        monto: cuota.monto.toNumber(),
      };
    }),
  };
}

export function aResumenFacturaListado(factura: FacturaListada): ResumenFacturaListado {
  return {
    ...aFacturaPedidoCliente(factura),
    cliente: { id: factura.pedido.cliente.id, nombre: factura.pedido.cliente.nombre },
    pedido: { numero: factura.pedido.numero },
  };
}

export interface DatosEstadoCuotas {
  periodicidadCuotas: PeriodicidadCuotas | null;
  numeroCuotas: number | null;
  fechaInicioCuotas: Date | null;
  cuotas: CuotaPersistida[];
  pagos: { monto: Prisma.Decimal; medio: MedioPago; confirmado: boolean }[];
  pedido: { detalles: { devoluciones: { montoCredito: Prisma.Decimal }[] }[] };
}

export interface PlanCuotasConReferencia {
  plan: PlanCuotasConEstado;
  referencia: CuotaReferenciaCobro | null;
}

export function movimientosDeCuotas(factura: DatosEstadoCuotas): MovimientosDeCuotas {
  return {
    pagosConfirmados: factura.pagos
      .filter(function (pago) {
        return pago.confirmado;
      })
      .map(function (pago) {
        return pago.monto;
      }),
    creditosAprobados: factura.pedido.detalles.flatMap(function (detalle) {
      return detalle.devoluciones.map(function (devolucion) {
        return devolucion.montoCredito;
      });
    }),
    transferenciasPendientes: factura.pagos
      .filter(function (pago) {
        return !pago.confirmado && pago.medio === 'transferencia';
      })
      .map(function (pago) {
        return pago.monto;
      }),
  };
}

export function tienePlanCuotas(factura: DatosEstadoCuotas): boolean {
  return (
    factura.periodicidadCuotas !== null &&
    factura.numeroCuotas !== null &&
    factura.fechaInicioCuotas !== null
  );
}

export function aEstadoDePlanCuotas(
  factura: DatosEstadoCuotas,
  instante: Date,
): PlanCuotasConReferencia | null {
  if (
    factura.periodicidadCuotas === null ||
    factura.numeroCuotas === null ||
    factura.fechaInicioCuotas === null
  ) {
    return null;
  }
  const estado = calcularEstadoDeCuotas(factura.cuotas, movimientosDeCuotas(factura), instante);
  const plan: PlanCuotasConEstado = {
    periodicidad: factura.periodicidadCuotas,
    numeroCuotas: factura.numeroCuotas,
    fechaInicio: fechaInicioDeCuotas(factura.fechaInicioCuotas),
    cuotas: estado.cuotas.map(function (cuota) {
      return {
        numero: cuota.numero,
        fecha: fechaEnZona(cuota.fecha),
        vencimiento: cuota.vencimiento.toISOString(),
        monto: cuota.monto.toNumber(),
        pagado: cuota.pagado.toNumber(),
        credito: cuota.credito.toNumber(),
        enVerificacion: cuota.enVerificacion.toNumber(),
        saldo: cuota.saldo.toNumber(),
        porCobrar: cuota.porCobrar.toNumber(),
        vencida: cuota.vencida,
        estado: cuota.estado,
      };
    }),
  };
  const referencia = plan.cuotas.find(function (cuota) {
    return cuota.numero === estado.referencia?.numero;
  });
  return {
    plan,
    referencia:
      estado.referencia && referencia
        ? {
            numero: referencia.numero,
            fecha: referencia.fecha,
            vencimiento: referencia.vencimiento,
            monto: referencia.monto,
            saldo: estado.referencia.saldo.toNumber(),
            porCobrar: estado.referencia.porCobrar.toNumber(),
          }
        : null,
  };
}

export function aPlanCuotasConEstado(
  factura: DatosEstadoCuotas,
  instante: Date,
): PlanCuotasConEstado | null {
  return aEstadoDePlanCuotas(factura, instante)?.plan ?? null;
}

export function aDetalleFacturaInterna(
  factura: FacturaDetallada,
  instante: Date,
): DetalleFacturaInterna {
  return {
    ...aFacturaPedidoCliente(factura),
    cliente: { id: factura.pedido.cliente.id, nombre: factura.pedido.cliente.nombre },
    pedido: { numero: factura.pedido.numero, estado: factura.pedido.estado },
    planCuotas: aPlanCuotasConEstado(factura, instante),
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
