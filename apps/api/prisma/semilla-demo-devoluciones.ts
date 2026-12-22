import { NOMBRE_VARIANTE_UNICA } from '@almacenity/tipos';
import { TipoMovimiento, type EstadoDevolucion, type Prisma } from '../src/generated/prisma/client';
import { fechaEnZona, inicioDelDia, sumarDias } from '../src/comun/fechas/zona-horaria';
import { generarDemo, type UsuariosDemo } from './semilla-demo';
import { EMPRESA_INICIAL_ID } from '../src/comun/contexto/contexto-peticion';
import { siguienteNumeroSemilla } from './numeracion-semilla';

const PREFIJO_CLAVE = 'semilla-devoluciones-';
const TOTAL_PEDIDOS = 15;
const STOCK_INICIAL = 500;
const HORA_MS = 3_600_000;
const DIA_MS = 24 * HORA_MS;
const FECHA_BASE_DEMO = new Date('2026-11-14T12:00:00.000Z');
const CATEGORIA = 'Hogar';
const UBICACION = { cuarto: 'Cuarto 2', caja: 'Caja 1' };
export const RUTA_FOTOS_DEMO = '/demo/devoluciones/';
const FOTOS_DISPONIBLES = [1, 2, 3].map(function (numero) {
  return `${RUTA_FOTOS_DEMO}foto-demo-${numero}.svg`;
});
const ESTADOS: EstadoDevolucion[] = ['pendiente', 'aprobada', 'rechazada'];
const MOTIVOS = [
  'Llegó con el empaque roto',
  'Presenta una mancha de fábrica',
  'Llegó con una pieza quebrada',
  'El producto no funciona al usarlo',
];

export interface VarianteDevolucionDemo {
  nombre: string;
  codigo: string | null;
  costo: number;
  stockActual: number;
}

export interface ProductoDevolucionDemo {
  codigo: string;
  nombre: string;
  precio: number;
  manejaVariantes: boolean;
  variantes: VarianteDevolucionDemo[];
}

export interface LineaPedidoDevolucionDemo {
  variante: string;
  cantidad: number;
  precioUnitario: number;
  costoUnitario: number;
}

export interface PagoDevolucionDemo {
  monto: number;
  fecha: Date;
}

export interface DevolucionDemo {
  linea: number;
  cantidad: number;
  motivo: string;
  estado: EstadoDevolucion;
  montoCredito: number;
  fecha: Date;
  fechaResolucion: Date | null;
  fotos: string[];
}

export interface PedidoDevolucionDemo {
  clave: string;
  cliente: number;
  fecha: Date;
  fechaFactura: Date;
  fechaEmpaque: Date;
  fechaEntrega: Date;
  total: number;
  saldo: number;
  lineas: LineaPedidoDevolucionDemo[];
  pagos: PagoDevolucionDemo[];
  devoluciones: DevolucionDemo[];
}

export interface MovimientoDevolucionDemo {
  variante: string;
  pedido: number | null;
  tipo: 'entrada' | 'salida' | 'devolucion' | 'merma';
  cantidad: number;
  costoUnitario: number;
  stockResultante: number;
  motivo: string;
  fecha: Date;
}

export interface PlanDevolucionesDemo {
  productos: ProductoDevolucionDemo[];
  clientes: { nombre: string; telefono: string }[];
  pedidos: PedidoDevolucionDemo[];
  movimientos: MovimientoDevolucionDemo[];
  fechaPrecio: Date;
}

interface VarianteBase {
  clave: string;
  producto: string;
  nombre: string;
  codigo: string | null;
  precio: number;
  costo: number;
}

const VARIANTES: VarianteBase[] = [
  {
    clave: 'DEMO-201|' + NOMBRE_VARIANTE_UNICA,
    producto: 'DEMO-201',
    nombre: NOMBRE_VARIANTE_UNICA,
    codigo: null,
    precio: 18000,
    costo: 9000,
  },
  {
    clave: 'DEMO-202|Blanca',
    producto: 'DEMO-202',
    nombre: 'Blanca',
    codigo: 'DEMO-202-B',
    precio: 15000,
    costo: 8000,
  },
  {
    clave: 'DEMO-202|Gris',
    producto: 'DEMO-202',
    nombre: 'Gris',
    codigo: 'DEMO-202-G',
    precio: 15000,
    costo: 8000,
  },
];

const NOMBRES_PRODUCTOS: Record<string, string> = {
  'DEMO-201': 'Demo Jarra de vidrio',
  'DEMO-202': 'Demo Toalla de mano',
};

export function claveVarianteDevolucion(codigo: string, variante: string): string {
  return `${codigo}|${variante}`;
}

function generarPedido(
  indice: number,
  totalClientes: number,
  fechaPrimerPedido: Date,
  empresaId: number,
): PedidoDevolucionDemo {
  const fecha = new Date(fechaPrimerPedido.getTime() + indice * 2 * DIA_MS);
  const fechaEntrega = new Date(fecha.getTime() + 2 * DIA_MS);
  const lineas = VARIANTES.map(function (variante, posicion) {
    return {
      variante: variante.clave,
      cantidad: 4 + ((indice + posicion) % 3),
      precioUnitario: variante.precio,
      costoUnitario: variante.costo,
    };
  });
  const devoluciones = lineas.map(function (linea, posicion) {
    const numero = indice * VARIANTES.length + posicion;
    const estado = ESTADOS[numero % ESTADOS.length];
    const cantidad = 1 + (numero % 2);
    const creada = new Date(
      fechaEntrega.getTime() + (1 + posicion) * DIA_MS + (numero % 5) * HORA_MS,
    );
    return {
      linea: posicion,
      cantidad,
      motivo: MOTIVOS[numero % MOTIVOS.length],
      estado,
      montoCredito: estado === 'aprobada' ? cantidad * linea.precioUnitario : 0,
      fecha: creada,
      fechaResolucion: estado === 'pendiente' ? null : new Date(creada.getTime() + DIA_MS),
      fotos: Array.from({ length: numero % 4 }, function (_valor, foto) {
        return FOTOS_DISPONIBLES[foto % FOTOS_DISPONIBLES.length];
      }),
    };
  });
  const total = lineas.reduce(function (suma, linea) {
    return suma + linea.cantidad * linea.precioUnitario;
  }, 0);
  const fechaFactura = new Date(fecha.getTime() + 2 * HORA_MS);
  const pagos =
    indice % 2 === 0
      ? [{ monto: Math.floor(total * 0.4), fecha: new Date(fechaEntrega.getTime() + HORA_MS) }]
      : [];
  const creditos = devoluciones.reduce(function (suma, devolucion) {
    return suma + devolucion.montoCredito;
  }, 0);
  const pagado = pagos.reduce(function (suma, pago) {
    return suma + pago.monto;
  }, 0);
  return {
    clave: `${PREFIJO_CLAVE}${empresaId === EMPRESA_INICIAL_ID ? '' : `${empresaId}-`}${String(
      indice + 1,
    ).padStart(3, '0')}`,
    cliente: indice % totalClientes,
    fecha,
    fechaFactura,
    fechaEmpaque: new Date(fecha.getTime() + DIA_MS),
    fechaEntrega,
    total,
    saldo: total - pagado - creditos,
    lineas,
    pagos,
    devoluciones,
  };
}

function generarMovimientos(
  pedidos: PedidoDevolucionDemo[],
  fechaEntrada: Date,
): MovimientoDevolucionDemo[] {
  const eventos: Omit<MovimientoDevolucionDemo, 'stockResultante'>[] = [];
  for (const variante of VARIANTES) {
    eventos.push({
      variante: variante.clave,
      pedido: null,
      tipo: 'entrada',
      cantidad: STOCK_INICIAL,
      costoUnitario: variante.costo,
      motivo: 'Inventario inicial de demostración para devoluciones',
      fecha: fechaEntrada,
    });
  }
  pedidos.forEach(function (pedido, indice) {
    for (const linea of pedido.lineas) {
      eventos.push({
        variante: linea.variante,
        pedido: indice,
        tipo: 'salida',
        cantidad: -linea.cantidad,
        costoUnitario: linea.costoUnitario,
        motivo: 'Entrega de pedido de demostración',
        fecha: pedido.fechaEntrega,
      });
    }
    for (const devolucion of pedido.devoluciones) {
      if (devolucion.estado !== 'aprobada' || !devolucion.fechaResolucion) {
        continue;
      }
      const linea = pedido.lineas[devolucion.linea];
      eventos.push({
        variante: linea.variante,
        pedido: indice,
        tipo: 'devolucion',
        cantidad: devolucion.cantidad,
        costoUnitario: linea.costoUnitario,
        motivo: 'Devolución aprobada: llega dañada y no vuelve al stock vendible',
        fecha: devolucion.fechaResolucion,
      });
      eventos.push({
        variante: linea.variante,
        pedido: indice,
        tipo: 'merma',
        cantidad: -devolucion.cantidad,
        costoUnitario: linea.costoUnitario,
        motivo: 'Merma por devolución aprobada',
        fecha: new Date(devolucion.fechaResolucion.getTime() + 1000),
      });
    }
  });
  const ordenados = eventos
    .map(function (evento, posicion) {
      return { evento, posicion };
    })
    .sort(function (a, b) {
      return a.evento.fecha.getTime() - b.evento.fecha.getTime() || a.posicion - b.posicion;
    });
  const stock = new Map<string, number>();
  return ordenados.map(function ({ evento }) {
    const resultante = (stock.get(evento.variante) ?? 0) + evento.cantidad;
    stock.set(evento.variante, resultante);
    return { ...evento, stockResultante: resultante };
  });
}

export function generarDevolucionesDemo(
  ahora: Date = FECHA_BASE_DEMO,
  empresaId = EMPRESA_INICIAL_ID,
): PlanDevolucionesDemo {
  const hoy = fechaEnZona(ahora);
  const fechaPrimerPedido = new Date(
    inicioDelDia(sumarDias(hoy, -40)).getTime() + 14 * HORA_MS,
  );
  const fechaPrecio = inicioDelDia(sumarDias(hoy, -60));
  const fechaEntrada = new Date(
    inicioDelDia(sumarDias(hoy, -50)).getTime() + 14 * HORA_MS,
  );
  const clientes = generarDemo(fechaPrimerPedido, empresaId).clientes.map(function (cliente) {
    return { nombre: cliente.nombre, telefono: cliente.telefono };
  });
  const pedidos = Array.from({ length: TOTAL_PEDIDOS }, function (_valor, indice) {
    return generarPedido(indice, clientes.length, fechaPrimerPedido, empresaId);
  });
  const movimientos = generarMovimientos(pedidos, fechaEntrada);
  const stockFinal = new Map<string, number>();
  for (const movimiento of movimientos) {
    stockFinal.set(movimiento.variante, movimiento.stockResultante);
  }
  const productos = Object.keys(NOMBRES_PRODUCTOS).map(function (codigo) {
    const variantes = VARIANTES.filter(function (variante) {
      return variante.producto === codigo;
    });
    return {
      codigo,
      nombre: NOMBRES_PRODUCTOS[codigo],
      precio: variantes[0].precio,
      manejaVariantes: variantes.length > 1,
      variantes: variantes.map(function (variante) {
        return {
          nombre: variante.nombre,
          codigo: variante.codigo,
          costo: variante.costo,
          stockActual: stockFinal.get(variante.clave) as number,
        };
      }),
    };
  });
  return {
    productos,
    clientes,
    pedidos,
    movimientos,
    fechaPrecio,
  };
}

function siguienteNumeroFactura(tx: Prisma.TransactionClient, empresaId: number): Promise<number> {
  return siguienteNumeroSemilla(tx, 'facturas', empresaId);
}

async function resolverClientes(
  tx: Prisma.TransactionClient,
  clientes: PlanDevolucionesDemo['clientes'],
  empresaId: number,
): Promise<number[]> {
  const ids: number[] = [];
  for (const datos of clientes) {
    const cliente = await tx.cliente.findFirst({
      where: { empresaId, telefono: datos.telefono, nombre: datos.nombre, usuarioId: null },
    });
    if (!cliente) {
      throw new Error(
        `Falta el cliente de demostración ${datos.nombre}; no se crearon las devoluciones de demostración.`,
      );
    }
    ids.push(cliente.id);
  }
  return ids;
}

async function crearProductos(
  tx: Prisma.TransactionClient,
  plan: PlanDevolucionesDemo,
  usuarioId: number,
  empresaId: number,
): Promise<Map<string, number>> {
  const categoria = await tx.categoria.findUniqueOrThrow({
    where: { empresaId_nombre: { empresaId, nombre: CATEGORIA } },
  });
  const ubicacion = await tx.ubicacion.findUniqueOrThrow({
    where: { empresaId_cuarto_caja: { empresaId, ...UBICACION } },
  });
  const variantes = new Map<string, number>();
  for (const datos of plan.productos) {
    const producto = await tx.producto.create({
      data: {
        empresaId,
        codigo: datos.codigo,
        nombre: datos.nombre,
        categoriaId: categoria.id,
        ubicacionId: ubicacion.id,
        manejaVariantes: datos.manejaVariantes,
      },
    });
    await tx.precio.create({
      data: {
        empresaId,
        productoId: producto.id,
        precio: datos.precio,
        vigenteDesde: plan.fechaPrecio,
        usuarioId,
      },
    });
    for (const variante of datos.variantes) {
      const creada = await tx.variante.create({
        data: {
          empresaId,
          productoId: producto.id,
          nombre: variante.nombre,
          codigo: variante.codigo,
          stockActual: variante.stockActual,
          stockReservado: 0,
          stockMinimo: 5,
          costoPromedio: variante.costo,
        },
      });
      variantes.set(claveVarianteDevolucion(datos.codigo, variante.nombre), creada.id);
    }
  }
  return variantes;
}

async function crearPedido(
  tx: Prisma.TransactionClient,
  pedido: PedidoDevolucionDemo,
  numero: number,
  clienteId: number,
  numeroFactura: number,
  variantes: Map<string, number>,
  usuarios: UsuariosDemo,
  empresaId: number,
): Promise<number> {
  const creado = await tx.pedido.create({
    data: {
      empresaId,
      numero,
      clienteId,
      creadoPorId: usuarios.encargadaId,
      empacadorId: usuarios.empacadorId,
      distribuidorId: usuarios.distribuidorId,
      estado: 'entregado',
      total: pedido.total,
      claveIdempotencia: pedido.clave,
      creadoEn: pedido.fecha,
      fechaEmpaque: pedido.fechaEmpaque,
      fechaEntrega: pedido.fechaEntrega,
      detalles: {
        create: pedido.lineas.map(function (linea) {
          return {
            varianteId: variantes.get(linea.variante) as number,
            cantidad: linea.cantidad,
            precioUnitario: linea.precioUnitario,
            costoUnitario: linea.costoUnitario,
          };
        }),
      },
    },
    include: { detalles: true },
  });
  const factura = await tx.factura.create({
    data: {
      empresaId,
      numero: numeroFactura,
      pedidoId: creado.id,
      fecha: pedido.fechaFactura,
      formaPago: 'contado',
      total: pedido.total,
      saldo: pedido.saldo,
      estado: pedido.saldo === 0 ? 'pagada' : 'pendiente',
    },
  });
  for (const pago of pedido.pagos) {
    await tx.pago.create({
      data: {
        empresaId,
        facturaId: factura.id,
        monto: pago.monto,
        medio: 'transferencia',
        fecha: pago.fecha,
        confirmado: true,
        recibidoPorId: usuarios.encargadaId,
        confirmadoPorId: usuarios.duenoId,
      },
    });
  }
  for (const devolucion of pedido.devoluciones) {
    const varianteId = variantes.get(pedido.lineas[devolucion.linea].variante);
    const detalle = creado.detalles.find(function (actual) {
      return actual.varianteId === varianteId;
    });
    if (!detalle) {
      throw new Error(`Falta la línea ${devolucion.linea} del pedido ${pedido.clave}.`);
    }
    await tx.devolucion.create({
      data: {
        empresaId,
        pedidoDetalleId: detalle.id,
        cantidad: devolucion.cantidad,
        motivo: devolucion.motivo,
        estado: devolucion.estado,
        montoCredito: devolucion.montoCredito,
        resueltoPorId: devolucion.fechaResolucion ? usuarios.encargadaId : null,
        fechaResolucion: devolucion.fechaResolucion,
        creadoEn: devolucion.fecha,
        fotos: {
          create: devolucion.fotos.map(function (url) {
            return { url };
          }),
        },
      },
    });
  }
  return creado.id;
}

export async function sembrarDevolucionesDemo(
  tx: Prisma.TransactionClient,
  usuarios: UsuariosDemo,
  empresaId = EMPRESA_INICIAL_ID,
  ahora: Date = new Date(),
): Promise<void> {
  const plan = generarDevolucionesDemo(ahora, empresaId);
  const codigos = plan.productos.map(function (producto) {
    return producto.codigo;
  });
  const existentes = await tx.producto.findMany({ where: { empresaId, codigo: { in: codigos } } });
  for (const producto of existentes) {
    const esperado = plan.productos.find(function (datos) {
      return datos.codigo === producto.codigo;
    });
    if (esperado && esperado.nombre !== producto.nombre) {
      throw new Error(
        `El código ${producto.codigo} ya pertenece a otro producto; no se crearon las devoluciones de demostración.`,
      );
    }
  }
  const pedidosExistentes = await tx.pedido.count({
    where: {
      claveIdempotencia: {
        in: plan.pedidos.map(function (pedido) {
          return pedido.clave;
        }),
      },
      empresaId,
    },
  });
  if (existentes.length === plan.productos.length && pedidosExistentes === plan.pedidos.length) {
    return;
  }
  if (existentes.length > 0 || pedidosExistentes > 0) {
    throw new Error(
      'Los datos de devoluciones de demostración están incompletos; no se modificaron. Revísalos manualmente.',
    );
  }
  const codigosVariante = plan.productos.flatMap(function (producto) {
    return producto.variantes.flatMap(function (variante) {
      return variante.codigo ? [variante.codigo] : [];
    });
  });
  const variantesOcupadas = await tx.variante.findMany({
    where: { empresaId, codigo: { in: codigosVariante } },
  });
  if (variantesOcupadas.length > 0) {
    throw new Error(
      `El código de variante ${variantesOcupadas[0].codigo} ya está en uso; no se crearon las devoluciones de demostración.`,
    );
  }
  const clientes = await resolverClientes(tx, plan.clientes, empresaId);
  const variantes = await crearProductos(tx, plan, usuarios.encargadaId, empresaId);
  let numeroFactura = await siguienteNumeroFactura(tx, empresaId);
  let numeroPedido = await siguienteNumeroSemilla(tx, 'pedidos', empresaId);
  const pedidos: number[] = [];
  for (const pedido of plan.pedidos) {
    pedidos.push(
      await crearPedido(
        tx,
        pedido,
        numeroPedido,
        clientes[pedido.cliente],
        numeroFactura,
        variantes,
        usuarios,
        empresaId,
      ),
    );
    numeroFactura += 1;
    numeroPedido += 1;
  }
  for (const movimiento of plan.movimientos) {
    await tx.movimientoInventario.create({
      data: {
        empresaId,
        varianteId: variantes.get(movimiento.variante) as number,
        usuarioId: usuarios.encargadaId,
        tipo: TipoMovimiento[movimiento.tipo],
        cantidad: movimiento.cantidad,
        costoUnitario: movimiento.costoUnitario,
        stockResultante: movimiento.stockResultante,
        motivo: movimiento.motivo,
        pedidoId: movimiento.pedido === null ? null : pedidos[movimiento.pedido],
        fecha: movimiento.fecha,
      },
    });
  }
}
