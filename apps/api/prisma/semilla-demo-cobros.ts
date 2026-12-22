import { NOMBRE_VARIANTE_UNICA } from '@almacenity/tipos';
import { fechaEnZona, finDelDia, sumarDias } from '../src/comun/fechas/zona-horaria';
import {
  TipoMovimiento,
  type EstadoFactura,
  type FormaPago,
  type MedioPago,
  type Prisma,
} from '../src/generated/prisma/client';
import { generarDemo, type UsuariosDemo } from './semilla-demo';
import { EMPRESA_INICIAL_ID } from '../src/comun/contexto/contexto-peticion';
import { siguienteNumeroSemilla } from './numeracion-semilla';

const PREFIJO_PEDIDO = 'semilla-cobros-';
const PREFIJO_PAGO = 'semilla-cobros-pago-';
const STOCK_INICIAL = 300;
const PRECIO = 20000;
const COSTO = 11000;
const HORA_MS = 3_600_000;
const DIA_MS = 24 * HORA_MS;
const PLAZO_FINANCIADO = 30;
const FECHA_PRECIO = new Date('2026-09-01T05:00:00.000Z');
const FECHA_ENTRADA = new Date('2026-09-05T14:00:00.000Z');
const FECHA_PRIMER_PEDIDO = new Date('2026-10-01T14:00:00.000Z');
const CATEGORIA = 'Hogar';
const UBICACION = { cuarto: 'Cuarto 2', caja: 'Caja 1' };

export const PRODUCTO_COBROS = {
  codigo: 'DEMO-301',
  nombre: 'Demo Bolsa reutilizable',
  variante: NOMBRE_VARIANTE_UNICA,
  precio: PRECIO,
  costo: COSTO,
};

export interface PagoCobroDemo {
  clave: string;
  monto: number;
  medio: MedioPago;
  confirmado: boolean;
  cuadre: number | null;
  fecha: Date;
}

export interface PedidoCobroDemo {
  clave: string;
  descripcion: string;
  cliente: number;
  estado: 'entregado' | 'cancelado';
  cantidad: number;
  total: number;
  fecha: Date;
  fechaFactura: Date;
  fechaEmpaque: Date | null;
  fechaEntrega: Date | null;
  cancelacion: { motivo: string; fecha: Date } | null;
  formaPago: FormaPago;
  fechaVencimiento: Date | null;
  saldo: number;
  estadoFactura: EstadoFactura;
  pagos: PagoCobroDemo[];
}

export interface CuadreCobroDemo {
  fecha: Date;
  montoEsperado: number;
  montoEntregado: number;
  diferencia: number;
}

export interface MovimientoCobroDemo {
  pedido: number | null;
  tipo: 'entrada' | 'salida';
  cantidad: number;
  stockResultante: number;
  motivo: string;
  fecha: Date;
}

export interface PlanCobrosDemo {
  clientes: { nombre: string; telefono: string }[];
  pedidos: PedidoCobroDemo[];
  cuadres: CuadreCobroDemo[];
  movimientos: MovimientoCobroDemo[];
  stockFinal: number;
}

interface PagoBase {
  monto: number;
  medio: MedioPago;
  confirmado: boolean;
  cuadre: number | null;
  horas: number;
}

interface PedidoBase {
  descripcion: string;
  cantidad: number;
  anulado: boolean;
  financiado: boolean;
  pagos: PagoBase[];
}

const PEDIDOS: PedidoBase[] = [
  {
    descripcion: 'Factura de contado sin pagos',
    cantidad: 3,
    anulado: false,
    financiado: false,
    pagos: [],
  },
  {
    descripcion: 'Factura financiada con una transferencia por confirmar',
    cantidad: 4,
    anulado: false,
    financiado: true,
    pagos: [{ monto: 30000, medio: 'transferencia', confirmado: false, cuadre: null, horas: 30 }],
  },
  {
    descripcion: 'Abono confirmado, transferencia y efectivo pendientes',
    cantidad: 5,
    anulado: false,
    financiado: false,
    pagos: [
      { monto: 20000, medio: 'transferencia', confirmado: true, cuadre: null, horas: 4 },
      { monto: 25000, medio: 'transferencia', confirmado: false, cuadre: null, horas: 26 },
      { monto: 15000, medio: 'efectivo', confirmado: false, cuadre: null, horas: 27 },
    ],
  },
  {
    descripcion: 'Efectivo pendiente de cuadre parcial',
    cantidad: 2,
    anulado: false,
    financiado: true,
    pagos: [{ monto: 16000.5, medio: 'efectivo', confirmado: false, cuadre: null, horas: 2 }],
  },
  {
    descripcion: 'Efectivo pendiente que cubre todo el saldo',
    cantidad: 1,
    anulado: false,
    financiado: false,
    pagos: [{ monto: 20000, medio: 'efectivo', confirmado: false, cuadre: null, horas: 3 }],
  },
  {
    descripcion: 'Efectivo cuadrado con faltante que pagó la factura',
    cantidad: 2,
    anulado: false,
    financiado: false,
    pagos: [{ monto: 40000, medio: 'efectivo', confirmado: true, cuadre: 0, horas: 1 }],
  },
  {
    descripcion: 'Efectivo cuadrado con faltante y saldo por cobrar',
    cantidad: 3,
    anulado: false,
    financiado: true,
    pagos: [{ monto: 25000, medio: 'efectivo', confirmado: true, cuadre: 0, horas: 2 }],
  },
  {
    descripcion: 'Efectivo cuadrado con sobrante',
    cantidad: 1,
    anulado: false,
    financiado: false,
    pagos: [{ monto: 20000, medio: 'efectivo', confirmado: true, cuadre: 1, horas: 1 }],
  },
  {
    descripcion: 'Factura anulada con una transferencia en revisión',
    cantidad: 2,
    anulado: true,
    financiado: false,
    pagos: [{ monto: 15000, medio: 'transferencia', confirmado: false, cuadre: null, horas: 3 }],
  },
  {
    descripcion: 'Factura anulada con efectivo en revisión',
    cantidad: 1,
    anulado: true,
    financiado: false,
    pagos: [{ monto: 12000, medio: 'efectivo', confirmado: false, cuadre: null, horas: 4 }],
  },
];

const ENTREGAS_CUADRES = [64500, 20300];

function sumar(valores: number[]): number {
  return (
    Math.round(
      valores.reduce(function (total, valor) {
        return total + valor * 100;
      }, 0),
    ) / 100
  );
}

function generarPedido(
  base: PedidoBase,
  indice: number,
  totalClientes: number,
  empresaId: number,
): PedidoCobroDemo {
  const fecha = new Date(FECHA_PRIMER_PEDIDO.getTime() + indice * 2 * DIA_MS);
  const prefijoEmpresa = empresaId === EMPRESA_INICIAL_ID ? '' : `${empresaId}-`;
  const fechaFactura = new Date(fecha.getTime() + 2 * HORA_MS);
  const fechaEmpaque = base.anulado ? null : new Date(fecha.getTime() + DIA_MS);
  const fechaEntrega = base.anulado ? null : new Date(fecha.getTime() + 2 * DIA_MS);
  const referencia = fechaEntrega ?? new Date(fechaFactura.getTime() + DIA_MS);
  const total = base.cantidad * PRECIO;
  const pagos = base.pagos.map(function (pago, posicion) {
    return {
      clave: `${PREFIJO_PAGO}${prefijoEmpresa}${String(indice + 1).padStart(3, '0')}-${posicion + 1}`,
      monto: pago.monto,
      medio: pago.medio,
      confirmado: pago.confirmado,
      cuadre: pago.cuadre,
      fecha: new Date(referencia.getTime() + pago.horas * HORA_MS),
    };
  });
  const confirmado = sumar(
    pagos
      .filter(function (pago) {
        return pago.confirmado;
      })
      .map(function (pago) {
        return pago.monto;
      }),
  );
  const saldo = base.anulado ? total : sumar([total, -confirmado]);
  let estadoFactura: EstadoFactura = saldo === 0 ? 'pagada' : 'pendiente';
  if (base.anulado) {
    estadoFactura = 'anulada';
  }
  return {
    clave: `${PREFIJO_PEDIDO}${prefijoEmpresa}${String(indice + 1).padStart(3, '0')}`,
    descripcion: base.descripcion,
    cliente: indice % totalClientes,
    estado: base.anulado ? 'cancelado' : 'entregado',
    cantidad: base.cantidad,
    total,
    fecha,
    fechaFactura,
    fechaEmpaque,
    fechaEntrega,
    cancelacion: base.anulado
      ? {
          motivo: 'Factura anulada: dato de demostración con pago pendiente de revisión',
          fecha: new Date(fechaFactura.getTime() + DIA_MS),
        }
      : null,
    formaPago: base.financiado ? 'financiado' : 'contado',
    fechaVencimiento: base.financiado
      ? finDelDia(sumarDias(fechaEnZona(fechaFactura), PLAZO_FINANCIADO))
      : null,
    saldo,
    estadoFactura,
    pagos,
  };
}

function generarCuadres(pedidos: PedidoCobroDemo[]): CuadreCobroDemo[] {
  return ENTREGAS_CUADRES.map(function (montoEntregado, indice) {
    const pagos = pedidos.flatMap(function (pedido) {
      return pedido.pagos.filter(function (pago) {
        return pago.cuadre === indice;
      });
    });
    const ultimo = Math.max(
      ...pagos.map(function (pago) {
        return pago.fecha.getTime();
      }),
    );
    const montoEsperado = sumar(
      pagos.map(function (pago) {
        return pago.monto;
      }),
    );
    return {
      fecha: new Date(ultimo + 6 * HORA_MS),
      montoEsperado,
      montoEntregado,
      diferencia: sumar([montoEntregado, -montoEsperado]),
    };
  });
}

function generarMovimientos(pedidos: PedidoCobroDemo[]): MovimientoCobroDemo[] {
  const movimientos: MovimientoCobroDemo[] = [
    {
      pedido: null,
      tipo: 'entrada',
      cantidad: STOCK_INICIAL,
      stockResultante: STOCK_INICIAL,
      motivo: 'Inventario inicial de demostración para cobros',
      fecha: FECHA_ENTRADA,
    },
  ];
  let stock = STOCK_INICIAL;
  pedidos.forEach(function (pedido, indice) {
    if (!pedido.fechaEntrega) {
      return;
    }
    stock -= pedido.cantidad;
    movimientos.push({
      pedido: indice,
      tipo: 'salida',
      cantidad: -pedido.cantidad,
      stockResultante: stock,
      motivo: `Entrega del pedido de demostración ${pedido.clave}`,
      fecha: pedido.fechaEntrega,
    });
  });
  return movimientos;
}

export function generarCobrosDemo(empresaId = EMPRESA_INICIAL_ID): PlanCobrosDemo {
  const clientes = generarDemo(FECHA_PRIMER_PEDIDO, empresaId)
    .clientes.filter(function (cliente) {
      return cliente.activo;
    })
    .map(function (cliente) {
      return { nombre: cliente.nombre, telefono: cliente.telefono };
    });
  const pedidos = PEDIDOS.map(function (base, indice) {
    return generarPedido(base, indice, clientes.length, empresaId);
  });
  const movimientos = generarMovimientos(pedidos);
  return {
    clientes,
    pedidos,
    cuadres: generarCuadres(pedidos),
    movimientos,
    stockFinal: movimientos[movimientos.length - 1].stockResultante,
  };
}

function clavesPagos(plan: PlanCobrosDemo): string[] {
  return plan.pedidos.flatMap(function (pedido) {
    return pedido.pagos.map(function (pago) {
      return pago.clave;
    });
  });
}

function siguienteNumeroFactura(
  tx: Prisma.TransactionClient,
  empresaId: number,
): Promise<number> {
  return siguienteNumeroSemilla(tx, 'facturas', empresaId);
}

async function resolverReferencias(
  tx: Prisma.TransactionClient,
  plan: PlanCobrosDemo,
  empresaId: number,
) {
  const clientes: number[] = [];
  for (const datos of plan.clientes) {
    const cliente = await tx.cliente.findFirst({
      where: { empresaId, telefono: datos.telefono, nombre: datos.nombre, usuarioId: null },
    });
    if (!cliente) {
      throw new Error(
        `Falta el cliente de demostración ${datos.nombre}; no se crearon los cobros de demostración.`,
      );
    }
    clientes.push(cliente.id);
  }
  const categoria = await tx.categoria.findUnique({
    where: { empresaId_nombre: { empresaId, nombre: CATEGORIA } },
  });
  if (!categoria) {
    throw new Error(`Falta la categoría ${CATEGORIA}; no se crearon los cobros de demostración.`);
  }
  const ubicacion = await tx.ubicacion.findUnique({
    where: { empresaId_cuarto_caja: { empresaId, ...UBICACION } },
  });
  if (!ubicacion) {
    throw new Error(
      `Falta la ubicación ${UBICACION.cuarto} / ${UBICACION.caja}; no se crearon los cobros de demostración.`,
    );
  }
  return { clientes, categoriaId: categoria.id, ubicacionId: ubicacion.id };
}

async function estadoActual(tx: Prisma.TransactionClient, plan: PlanCobrosDemo, empresaId: number) {
  const claves = clavesPagos(plan);
  const producto = await tx.producto.findUnique({
    where: { empresaId_codigo: { empresaId, codigo: PRODUCTO_COBROS.codigo } },
  });
  if (producto && producto.nombre !== PRODUCTO_COBROS.nombre) {
    throw new Error(
      `El código ${PRODUCTO_COBROS.codigo} ya pertenece a otro producto; no se crearon los cobros de demostración.`,
    );
  }
  const pedidos = await tx.pedido.count({
    where: {
      claveIdempotencia: {
        in: plan.pedidos.map(function (pedido) {
          return pedido.clave;
        }),
      },
    },
  });
  const pagos = await tx.pago.count({ where: { claveIdempotencia: { in: claves } } });
  const cuadres = await tx.cuadreEfectivo.count({
    where: { pagos: { some: { claveIdempotencia: { in: claves } } } },
  });
  return { producto: producto !== null, pedidos, pagos, cuadres, claves };
}

export async function sembrarCobrosDemo(
  tx: Prisma.TransactionClient,
  usuarios: UsuariosDemo,
  empresaId = EMPRESA_INICIAL_ID,
): Promise<void> {
  const plan = generarCobrosDemo(empresaId);
  const actual = await estadoActual(tx, plan, empresaId);
  const completo =
    actual.producto &&
    actual.pedidos === plan.pedidos.length &&
    actual.pagos === actual.claves.length &&
    actual.cuadres === plan.cuadres.length;
  if (completo) {
    return;
  }
  if (actual.producto || actual.pedidos > 0 || actual.pagos > 0 || actual.cuadres > 0) {
    throw new Error(
      'Los datos de cobros de demostración están incompletos o chocan con otros registros; no se modificaron. Revísalos manualmente.',
    );
  }
  const referencias = await resolverReferencias(tx, plan, empresaId);

  const producto = await tx.producto.create({
    data: {
      empresaId,
      codigo: PRODUCTO_COBROS.codigo,
      nombre: PRODUCTO_COBROS.nombre,
      categoriaId: referencias.categoriaId,
      ubicacionId: referencias.ubicacionId,
      manejaVariantes: false,
    },
  });
  await tx.precio.create({
    data: {
      empresaId,
      productoId: producto.id,
      precio: PRODUCTO_COBROS.precio,
      vigenteDesde: FECHA_PRECIO,
      usuarioId: usuarios.encargadaId,
    },
  });
  const variante = await tx.variante.create({
    data: {
      empresaId,
      productoId: producto.id,
      nombre: PRODUCTO_COBROS.variante,
      stockActual: plan.stockFinal,
      stockReservado: 0,
      stockMinimo: 5,
      costoPromedio: PRODUCTO_COBROS.costo,
    },
  });

  const cuadres: number[] = [];
  for (const cuadre of plan.cuadres) {
    const creado = await tx.cuadreEfectivo.create({
      data: {
        empresaId,
        distribuidorId: usuarios.distribuidorId,
        recibidoPorId: usuarios.encargadaId,
        fecha: cuadre.fecha,
        montoEsperado: cuadre.montoEsperado,
        montoEntregado: cuadre.montoEntregado,
        diferencia: cuadre.diferencia,
      },
    });
    cuadres.push(creado.id);
  }

  let numeroFactura = await siguienteNumeroFactura(tx, empresaId);
  let numeroPedido = await siguienteNumeroSemilla(tx, 'pedidos', empresaId);
  const pedidos: number[] = [];
  for (const pedido of plan.pedidos) {
    const creado = await tx.pedido.create({
      data: {
        empresaId,
        numero: numeroPedido,
        clienteId: referencias.clientes[pedido.cliente],
        creadoPorId: usuarios.encargadaId,
        empacadorId: pedido.fechaEmpaque ? usuarios.empacadorId : null,
        distribuidorId: pedido.fechaEntrega ? usuarios.distribuidorId : null,
        estado: pedido.estado,
        total: pedido.total,
        claveIdempotencia: pedido.clave,
        creadoEn: pedido.fecha,
        fechaEmpaque: pedido.fechaEmpaque,
        fechaEntrega: pedido.fechaEntrega,
        motivoCancelacion: pedido.cancelacion ? pedido.cancelacion.motivo : null,
        canceladoPorId: pedido.cancelacion ? usuarios.encargadaId : null,
        fechaCancelacion: pedido.cancelacion ? pedido.cancelacion.fecha : null,
        detalles: {
          create: [
            {
              varianteId: variante.id,
              cantidad: pedido.cantidad,
              precioUnitario: PRODUCTO_COBROS.precio,
              costoUnitario: PRODUCTO_COBROS.costo,
            },
          ],
        },
      },
    });
    pedidos.push(creado.id);
    numeroPedido += 1;
    const factura = await tx.factura.create({
      data: {
        empresaId,
        numero: numeroFactura,
        pedidoId: creado.id,
        fecha: pedido.fechaFactura,
        formaPago: pedido.formaPago,
        fechaVencimiento: pedido.fechaVencimiento,
        total: pedido.total,
        saldo: pedido.saldo,
        estado: pedido.estadoFactura,
      },
    });
    numeroFactura += 1;
    for (const pago of pedido.pagos) {
      await tx.pago.create({
        data: {
          empresaId,
          facturaId: factura.id,
          monto: pago.monto,
          medio: pago.medio,
          fecha: pago.fecha,
          confirmado: pago.confirmado,
          recibidoPorId: usuarios.distribuidorId,
          confirmadoPorId: pago.confirmado
            ? pago.medio === 'efectivo'
              ? usuarios.encargadaId
              : usuarios.duenoId
            : null,
          cuadreId: pago.cuadre === null ? null : cuadres[pago.cuadre],
          claveIdempotencia: pago.clave,
        },
      });
    }
  }

  for (const movimiento of plan.movimientos) {
    await tx.movimientoInventario.create({
      data: {
        empresaId,
        varianteId: variante.id,
        usuarioId: usuarios.encargadaId,
        tipo: TipoMovimiento[movimiento.tipo],
        cantidad: movimiento.cantidad,
        costoUnitario: PRODUCTO_COBROS.costo,
        stockResultante: movimiento.stockResultante,
        motivo: movimiento.motivo,
        pedidoId: movimiento.pedido === null ? null : pedidos[movimiento.pedido],
        fecha: movimiento.fecha,
      },
    });
  }
}
