import { NOMBRE_VARIANTE_UNICA } from '@almacenity/tipos';
import { fechaEnZona, finDelDia, inicioDelDia, sumarDias } from '../src/comun/fechas/zona-horaria';
import {
  TipoMovimiento,
  type EstadoFactura,
  type EstadoPedido,
  type FormaPago,
  type MedioPago,
  type Prisma,
} from '../src/generated/prisma/client';
import { EMPRESA_INICIAL_ID } from '../src/comun/contexto/contexto-peticion';
import { siguienteNumeroSemilla } from './numeracion-semilla';

const PREFIJO_CLAVE = 'semilla-demo-';
const TOTAL_PEDIDOS = 60;
const PRIMER_PENDIENTE = 56;
const ANULADOS = [4, 13, 22, 31, 40, 49];
const EMPACADOS = [7, 18, 29, 43, 52];
const FACTURAS_CON_POSIBLE_PAGO_TOTAL = 44;
const PLAZOS = [15, 30, 60];
const DIAS_PRECIO_INICIAL = 200;
export const STOCK_INICIAL = 1000;
const HORA_MS = 3_600_000;
const DIA_MS = 24 * HORA_MS;

export interface ClienteDemo {
  nombre: string;
  telefono: string;
  direccion: string;
  activo: boolean;
}

export interface VarianteDemo {
  nombre: string;
  stockMinimo: number;
  costo: number;
}

export interface ProductoDemo {
  codigo: string;
  nombre: string;
  categoria: string;
  ubicacion: { cuarto: string; caja: string } | null;
  precio: number;
  variantes: VarianteDemo[];
}

export interface LineaDemo {
  codigo: string;
  variante: string;
  cantidad: number;
  precioUnitario: number;
  costoUnitario: number;
}

export interface PagoDemo {
  monto: number;
  medio: MedioPago;
  confirmado: boolean;
  fecha: Date;
}

export interface FacturaDemo {
  fecha: Date;
  formaPago: FormaPago;
  fechaVencimiento: Date | null;
  total: number;
  saldo: number;
  estado: EstadoFactura;
  pagos: PagoDemo[];
}

export interface PedidoDemo {
  clave: string;
  cliente: number;
  estado: EstadoPedido;
  fecha: Date;
  nota: string | null;
  total: number;
  lineas: LineaDemo[];
  factura: FacturaDemo | null;
  fechaEmpaque: Date | null;
  cancelacion: { motivo: string; fecha: Date } | null;
}

export interface PlanDemo {
  clientes: ClienteDemo[];
  productos: ProductoDemo[];
  pedidos: PedidoDemo[];
  fechaPrecioInicial: Date;
}

export interface UsuariosDemo {
  encargadaId: number;
  empacadorId: number;
  distribuidorId: number;
  duenoId: number;
}

const NOMBRES_CLIENTES = [
  'Demo Tienda San José',
  'Demo Tienda La Playa',
  'Demo Miscelánea Aurora',
  'Demo Miscelánea El Parque',
  'Demo Supermercado Norte',
  'Demo Supermercado 2',
  'Demo Supermercado 10',
  'Demo Droguería Central',
  'Demo Ferretería El Tornillo',
  'Demo Panadería Dulce Hogar',
  'Demo Papelería Lápiz Rojo',
  'Demo Almacén Ñapa',
];

const CLIENTE_INACTIVO = 'Demo Bodega Cerrada';

const PRODUCTOS: ProductoDemo[] = [
  {
    codigo: 'DEMO-01',
    nombre: 'Demo Trapeador',
    categoria: 'Aseo',
    ubicacion: { cuarto: 'Cuarto 1', caja: 'Caja 1' },
    precio: 12000,
    variantes: [{ nombre: NOMBRE_VARIANTE_UNICA, stockMinimo: 5, costo: 7000 }],
  },
  {
    codigo: 'DEMO-02',
    nombre: 'Demo Mantel',
    categoria: 'Hogar',
    ubicacion: { cuarto: 'Cuarto 2', caja: 'Caja 1' },
    precio: 25000,
    variantes: [
      { nombre: 'Azul', stockMinimo: 5, costo: 15000 },
      { nombre: 'Rojo', stockMinimo: 5, costo: 15000 },
    ],
  },
  {
    codigo: 'DEMO-03',
    nombre: 'Demo Olla sin ubicación',
    categoria: 'Cocina',
    ubicacion: null,
    precio: 48000,
    variantes: [{ nombre: NOMBRE_VARIANTE_UNICA, stockMinimo: 2, costo: 30000 }],
  },
  {
    codigo: 'DEMO-04',
    nombre: 'Demo Vaso',
    categoria: 'Cocina',
    ubicacion: { cuarto: 'Cuarto 2', caja: 'Caja 2' },
    precio: 3500,
    variantes: [{ nombre: NOMBRE_VARIANTE_UNICA, stockMinimo: 10, costo: 1800 }],
  },
];

function aplanarVariantes() {
  return PRODUCTOS.flatMap(function (producto) {
    return producto.variantes.map(function (variante) {
      return { producto, variante };
    });
  });
}

function generarLineas(indice: number): LineaDemo[] {
  const opciones = aplanarVariantes();
  const lineas: LineaDemo[] = [];
  for (let posicion = 0; posicion < (indice % 3) + 1; posicion++) {
    const { producto, variante } = opciones[(indice + posicion) % opciones.length];
    lineas.push({
      codigo: producto.codigo,
      variante: variante.nombre,
      cantidad: ((indice + posicion) % 4) + 1,
      precioUnitario: producto.precio,
      costoUnitario: variante.costo,
    });
  }
  return lineas;
}

function estadoPedido(indice: number): EstadoPedido {
  if (indice >= PRIMER_PENDIENTE) {
    return 'pendiente';
  }
  if (ANULADOS.includes(indice)) {
    return 'cancelado';
  }
  return EMPACADOS.includes(indice) ? 'empacado' : 'facturado';
}

function generarPagos(
  total: number,
  fecha: Date,
  facturaVigente: number,
): { pagos: PagoDemo[]; saldo: number; estado: EstadoFactura } {
  const momento = new Date(fecha.getTime() + HORA_MS);
  if (facturaVigente < FACTURAS_CON_POSIBLE_PAGO_TOTAL && facturaVigente % 2 === 0) {
    if (facturaVigente % 6 === 0) {
      const primero = Math.floor(total / 2);
      return {
        saldo: 0,
        estado: 'pagada',
        pagos: [
          { monto: primero, medio: 'transferencia', confirmado: true, fecha: momento },
          {
            monto: total - primero,
            medio: 'transferencia',
            confirmado: true,
            fecha: new Date(momento.getTime() + HORA_MS),
          },
        ],
      };
    }
    return {
      saldo: 0,
      estado: 'pagada',
      pagos: [{ monto: total, medio: 'transferencia', confirmado: true, fecha: momento }],
    };
  }
  if (facturaVigente % 4 === 1) {
    const abono = Math.floor(total * 0.4);
    return {
      saldo: total - abono,
      estado: 'pendiente',
      pagos: [{ monto: abono, medio: 'transferencia', confirmado: true, fecha: momento }],
    };
  }
  if (facturaVigente % 4 === 3) {
    return {
      saldo: total,
      estado: 'pendiente',
      pagos: [{ monto: total, medio: 'efectivo', confirmado: false, fecha: momento }],
    };
  }
  return { saldo: total, estado: 'pendiente', pagos: [] };
}

function generarFactura(
  indice: number,
  estado: EstadoPedido,
  total: number,
  fechaPedido: Date,
  facturaVigente: number,
): FacturaDemo {
  const fecha = new Date(fechaPedido.getTime() + 2 * HORA_MS);
  const financiada = estado !== 'cancelado' && indice % 3 === 0;
  const plazo = PLAZOS[indice % PLAZOS.length];
  const base = {
    fecha,
    formaPago: financiada ? ('financiado' as const) : ('contado' as const),
    fechaVencimiento: financiada ? finDelDia(sumarDias(fechaEnZona(fecha), plazo)) : null,
    total,
  };
  if (estado === 'cancelado') {
    return { ...base, saldo: total, estado: 'anulada', pagos: [] };
  }
  return { ...base, ...generarPagos(total, fecha, facturaVigente) };
}

export function generarDemo(ahora: Date, empresaId = EMPRESA_INICIAL_ID): PlanDemo {
  const hoy = fechaEnZona(ahora);
  const prefijoClave =
    empresaId === EMPRESA_INICIAL_ID ? PREFIJO_CLAVE : `${PREFIJO_CLAVE}${empresaId}-`;
  const clientes: ClienteDemo[] = [...NOMBRES_CLIENTES, CLIENTE_INACTIVO].map(
    function (nombre, indice) {
      return {
        nombre,
        telefono: `3009990${String(201 + indice)}`,
        direccion: `Calle Demo ${indice + 1} # ${indice + 10}-20`,
        activo: nombre !== CLIENTE_INACTIVO,
      };
    },
  );

  let facturaVigente = 0;
  const pedidos: PedidoDemo[] = [];
  for (let indice = 0; indice < TOTAL_PEDIDOS; indice++) {
    const estado = estadoPedido(indice);
    const diasAtras = (TOTAL_PEDIDOS - indice) * 2;
    const fecha = new Date(
      inicioDelDia(sumarDias(hoy, -diasAtras)).getTime() + (8 + (indice % 8)) * HORA_MS,
    );
    const lineas = generarLineas(indice);
    const total = lineas.reduce(function (suma, linea) {
      return suma + linea.cantidad * linea.precioUnitario;
    }, 0);
    let factura: FacturaDemo | null = null;
    if (estado !== 'pendiente') {
      factura = generarFactura(indice, estado, total, fecha, facturaVigente);
      if (estado !== 'cancelado') {
        facturaVigente += 1;
      }
    }
    pedidos.push({
      clave: `${prefijoClave}${String(indice + 1).padStart(3, '0')}`,
      cliente: indice % clientes.length,
      estado,
      fecha,
      nota: indice % 4 === 0 ? 'Empacar con cuidado: pedido de demostración' : null,
      total,
      lineas,
      factura,
      fechaEmpaque: estado === 'empacado' ? new Date(fecha.getTime() + 5 * HORA_MS) : null,
      cancelacion:
        estado === 'cancelado'
          ? {
              motivo: 'Factura anulada: dato de demostración',
              fecha: new Date(fecha.getTime() + DIA_MS),
            }
          : null,
    });
  }

  return {
    clientes,
    productos: PRODUCTOS,
    pedidos,
    fechaPrecioInicial: inicioDelDia(sumarDias(hoy, -DIAS_PRECIO_INICIAL)),
  };
}

function claveVariante(codigo: string, variante: string): string {
  return `${codigo}|${variante}`;
}

async function sembrarClientesDemo(
  tx: Prisma.TransactionClient,
  clientes: ClienteDemo[],
  empresaId = EMPRESA_INICIAL_ID,
): Promise<number[]> {
  const ids: number[] = [];
  for (const datos of clientes) {
    const existente = await tx.cliente.findFirst({
      where: { empresaId, telefono: datos.telefono, nombre: datos.nombre, usuarioId: null },
    });
    ids.push(
      existente
        ? existente.id
        : (await tx.cliente.create({ data: { ...datos, empresaId } })).id,
    );
  }
  return ids;
}

async function crearProductoDemo(
  tx: Prisma.TransactionClient,
  datos: ProductoDemo,
  fecha: Date,
  usuarioId: number,
  empresaId = EMPRESA_INICIAL_ID,
): Promise<number> {
  const categoria = await tx.categoria.findUniqueOrThrow({
    where: { empresaId_nombre: { empresaId, nombre: datos.categoria } },
  });
  const ubicacion = datos.ubicacion
    ? await tx.ubicacion.findUniqueOrThrow({
        where: { empresaId_cuarto_caja: { empresaId, ...datos.ubicacion } },
      })
    : null;
  const producto = await tx.producto.create({
    data: {
      empresaId,
      codigo: datos.codigo,
      nombre: datos.nombre,
      categoriaId: categoria.id,
      ubicacionId: ubicacion ? ubicacion.id : null,
      manejaVariantes: datos.variantes.length > 1,
    },
  });
  await tx.precio.create({
    data: {
      empresaId,
      productoId: producto.id,
      precio: datos.precio,
      vigenteDesde: fecha,
      usuarioId,
    },
  });
  for (const variante of datos.variantes) {
    const creada = await tx.variante.create({
      data: {
        empresaId,
        productoId: producto.id,
        nombre: variante.nombre,
        stockActual: STOCK_INICIAL,
        stockMinimo: variante.stockMinimo,
        costoPromedio: variante.costo,
      },
    });
    await tx.movimientoInventario.create({
      data: {
        empresaId,
        varianteId: creada.id,
        usuarioId,
        tipo: TipoMovimiento.entrada,
        cantidad: STOCK_INICIAL,
        costoUnitario: variante.costo,
        stockResultante: STOCK_INICIAL,
        motivo: 'Inventario inicial de demostración',
        fecha,
      },
    });
  }
  return producto.id;
}

async function sembrarProductosDemo(
  tx: Prisma.TransactionClient,
  plan: PlanDemo,
  usuarioId: number,
  empresaId = EMPRESA_INICIAL_ID,
): Promise<Map<string, number>> {
  const ids = new Map<string, number>();
  for (const datos of plan.productos) {
    const existente = await tx.producto.findUnique({
      where: { empresaId_codigo: { empresaId, codigo: datos.codigo } },
    });
    if (existente && existente.nombre !== datos.nombre) {
      throw new Error(
        `El código ${datos.codigo} ya pertenece a otro producto; no se crearon los datos de demostración.`,
      );
    }
    const productoId = existente
      ? existente.id
      : await crearProductoDemo(tx, datos, plan.fechaPrecioInicial, usuarioId, empresaId);
    const variantes = await tx.variante.findMany({ where: { empresaId, productoId } });
    for (const variante of variantes) {
      ids.set(claveVariante(datos.codigo, variante.nombre), variante.id);
    }
  }
  return ids;
}

function siguienteNumeroFactura(
  tx: Prisma.TransactionClient,
  empresaId: number,
): Promise<number> {
  return siguienteNumeroSemilla(tx, 'facturas', empresaId);
}

async function crearPedidoDemo(
  tx: Prisma.TransactionClient,
  pedido: PedidoDemo,
  numero: number,
  clienteId: number,
  variantes: Map<string, number>,
  usuarios: UsuariosDemo,
  empresaId: number,
): Promise<number> {
  const detalles = pedido.lineas.map(function (linea) {
    const varianteId = variantes.get(claveVariante(linea.codigo, linea.variante));
    if (varianteId === undefined) {
      throw new Error(`Falta la variante ${linea.variante} del producto ${linea.codigo}.`);
    }
    return {
      varianteId,
      cantidad: linea.cantidad,
      precioUnitario: linea.precioUnitario,
      costoUnitario: linea.costoUnitario,
    };
  });
  const creado = await tx.pedido.create({
    data: {
      empresaId,
      numero,
      clienteId,
      creadoPorId: usuarios.encargadaId,
      estado: pedido.estado,
      total: pedido.total,
      nota: pedido.nota,
      claveIdempotencia: pedido.clave,
      creadoEn: pedido.fecha,
      empacadorId: pedido.fechaEmpaque ? usuarios.empacadorId : null,
      fechaEmpaque: pedido.fechaEmpaque,
      motivoCancelacion: pedido.cancelacion ? pedido.cancelacion.motivo : null,
      canceladoPorId: pedido.cancelacion ? usuarios.encargadaId : null,
      fechaCancelacion: pedido.cancelacion ? pedido.cancelacion.fecha : null,
      detalles: { create: detalles },
    },
  });
  if (pedido.estado !== 'cancelado') {
    for (const detalle of detalles) {
      await tx.variante.update({
        where: { id: detalle.varianteId },
        data: { stockReservado: { increment: detalle.cantidad } },
      });
    }
  }
  return creado.id;
}

async function crearFacturaDemo(
  tx: Prisma.TransactionClient,
  factura: FacturaDemo,
  pedidoId: number,
  numero: number,
  usuarios: UsuariosDemo,
  empresaId: number,
): Promise<void> {
  const creada = await tx.factura.create({
    data: {
      empresaId,
      numero,
      pedidoId,
      fecha: factura.fecha,
      formaPago: factura.formaPago,
      fechaVencimiento: factura.fechaVencimiento,
      total: factura.total,
      saldo: factura.saldo,
      estado: factura.estado,
    },
  });
  for (const pago of factura.pagos) {
    await tx.pago.create({
      data: {
        empresaId,
        facturaId: creada.id,
        monto: pago.monto,
        medio: pago.medio,
        fecha: pago.fecha,
        confirmado: pago.confirmado,
        recibidoPorId: pago.medio === 'efectivo' ? usuarios.distribuidorId : usuarios.encargadaId,
        confirmadoPorId: pago.confirmado ? usuarios.duenoId : null,
      },
    });
  }
}

export async function sembrarDemo(
  tx: Prisma.TransactionClient,
  usuarios: UsuariosDemo,
  ahora: Date,
  empresaId = EMPRESA_INICIAL_ID,
): Promise<void> {
  const plan = generarDemo(ahora, empresaId);
  const idsClientes = await sembrarClientesDemo(tx, plan.clientes, empresaId);
  const variantes = await sembrarProductosDemo(tx, plan, usuarios.encargadaId, empresaId);
  let numeroFactura: number | null = null;
  let numeroPedido: number | null = null;
  for (const pedido of plan.pedidos) {
    const existente = await tx.pedido.findUnique({ where: { claveIdempotencia: pedido.clave } });
    if (existente) {
      continue;
    }
    numeroPedido =
      numeroPedido === null
        ? await siguienteNumeroSemilla(tx, 'pedidos', empresaId)
        : numeroPedido + 1;
    const pedidoId = await crearPedidoDemo(
      tx,
      pedido,
      numeroPedido,
      idsClientes[pedido.cliente],
      variantes,
      usuarios,
      empresaId,
    );
    if (pedido.factura) {
      numeroFactura =
        numeroFactura === null ? await siguienteNumeroFactura(tx, empresaId) : numeroFactura + 1;
      await crearFacturaDemo(tx, pedido.factura, pedidoId, numeroFactura, usuarios, empresaId);
    }
  }
}
