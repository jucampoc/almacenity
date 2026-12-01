import { NOMBRE_VARIANTE_UNICA } from '@almacenity/tipos';
import { calcularCostoPromedio } from '../src/inventario/movimientos/costo-promedio';
import { Prisma, TipoMovimiento } from '../src/generated/prisma/client';
import { EMPRESA_INICIAL_ID } from '../src/comun/contexto/contexto-peticion';

const FECHA_PRECIO = new Date('2026-01-01T05:00:00.000Z');
const FECHA_ENTRADA = new Date('2026-01-15T14:00:00.000Z');
const FECHA_HISTORIAL = new Date('2026-02-02T13:00:00.000Z');
const DIA_MS = 86_400_000;
const HORA_MS = 3_600_000;
const DIAS_HASTA_SALIDA = 5;
const CODIGO_HISTORIAL = 'DEMO-134';
const CODIGO_AJUSTES = 'DEMO-135';
const FECHA_AJUSTES = new Date('2026-03-02T15:00:00.000Z');
const DIAS_ENTRE_AJUSTES = 9;
const PRIMER_CODIGO = 101;
const TOTAL_VISIBLES = 32;
const STOCK_NORMAL = 40;
const STOCK_BAJO = 3;
const STOCK_VENDIDO = 12;
const STOCK_SIN_MINIMO = 20;
const MINIMO_NORMAL = 5;
const MINIMO_ALTO = 10;

export type EscenarioStock = 'normal' | 'bajo' | 'agotado' | 'limite' | 'sin_minimo';

export interface MovimientoInventarioDemo {
  tipo: 'entrada' | 'salida' | 'ajuste';
  cantidad: number;
  costoUnitario: number;
  stockResultante: number;
  motivo: string;
  fecha: Date;
}

export interface VarianteInventarioDemo {
  nombre: string;
  codigo: string | null;
  activo: boolean;
  escenario: EscenarioStock;
  stockActual: number;
  stockMinimo: number;
  costoPromedio: number;
  movimientos: MovimientoInventarioDemo[];
}

export interface ProductoInventarioDemo {
  codigo: string;
  nombre: string;
  categoria: string;
  ubicacion: { cuarto: string; caja: string } | null;
  precio: number;
  descuentoPorcentaje: number | null;
  activo: boolean;
  manejaVariantes: boolean;
  variantes: VarianteInventarioDemo[];
}

export interface PlanInventarioDemo {
  categorias: string[];
  ubicaciones: { cuarto: string; caja: string }[];
  productos: ProductoInventarioDemo[];
  fechaPrecio: Date;
}

const CATEGORIAS = [
  'Demo Limpieza',
  'Demo Menaje',
  'Demo Decoración',
  'Demo Papelería',
  'Demo Herramientas',
  'Demo Textiles',
];

const UBICACIONES = ['Demo Cuarto A', 'Demo Cuarto B'].flatMap(function (cuarto) {
  return ['Caja 1', 'Caja 2', 'Caja 3', 'Caja 4'].map(function (caja) {
    return { cuarto, caja };
  });
});

const NOMBRES = [
  'Demo Detergente líquido',
  'Demo Sartén antiadherente',
  'Demo Portarretrato',
  'Demo Cuaderno argollado',
  'Demo Martillo',
  'Demo Cobija polar',
  'Demo Limpiavidrios',
  'Demo Juego de cubiertos',
  'Demo Florero',
  'Demo Caja de esferos',
  'Demo Destornillador',
  'Demo Toalla de mano',
  'Demo Desinfectante',
  'Demo Tabla de picar',
  'Demo Lámpara de mesa',
  'Demo Resma de papel',
  'Demo Cinta métrica',
  'Demo Sábana doble',
  'Demo Guantes de aseo',
  'Demo Colador',
  'Demo Reloj de pared',
  'Demo Marcadores',
  'Demo Alicate',
  'Demo Cojín',
  'Demo Esponja',
  'Demo Termo',
  'Demo Espejo',
  'Demo Carpeta',
  'Demo Linterna',
  'Demo Mantel individual',
  'Demo Balde',
  'Demo Rallador',
  'Demo Producto descontinuado',
];

function escenarioDe(indice: number): EscenarioStock {
  if (indice % 4 === 1) {
    return 'bajo';
  }
  if (indice % 4 === 2) {
    return 'agotado';
  }
  if (indice % 8 === 3) {
    return 'limite';
  }
  return indice % 8 === 7 ? 'sin_minimo' : 'normal';
}

function sumarDias(fecha: Date, dias: number): Date {
  return new Date(fecha.getTime() + dias * DIA_MS);
}

function movimientoEntrada(cantidad: number, costo: number, fecha: Date): MovimientoInventarioDemo {
  return {
    tipo: 'entrada',
    cantidad,
    costoUnitario: costo,
    stockResultante: cantidad,
    motivo: 'Inventario inicial de demostración',
    fecha,
  };
}

function crearVariante(
  nombre: string,
  codigo: string | null,
  escenario: EscenarioStock,
  costo: number,
  fecha: Date,
  activo = true,
): VarianteInventarioDemo {
  const base = { nombre, codigo, activo, escenario, costoPromedio: costo };
  if (escenario === 'agotado') {
    return {
      ...base,
      stockActual: 0,
      stockMinimo: MINIMO_NORMAL,
      movimientos: [
        movimientoEntrada(STOCK_VENDIDO, costo, fecha),
        {
          tipo: 'salida',
          cantidad: -STOCK_VENDIDO,
          costoUnitario: costo,
          stockResultante: 0,
          motivo: 'Salida de demostración',
          fecha: sumarDias(fecha, DIAS_HASTA_SALIDA),
        },
      ],
    };
  }
  const niveles: Record<Exclude<EscenarioStock, 'agotado'>, [number, number]> = {
    normal: [STOCK_NORMAL, MINIMO_NORMAL],
    bajo: [STOCK_BAJO, MINIMO_ALTO],
    limite: [MINIMO_NORMAL, MINIMO_NORMAL],
    sin_minimo: [STOCK_SIN_MINIMO, 0],
  };
  const [stockActual, stockMinimo] = niveles[escenario];
  return {
    ...base,
    stockActual,
    stockMinimo,
    movimientos: [movimientoEntrada(stockActual, costo, fecha)],
  };
}

function crearVariantes(indice: number, codigo: string, costo: number): VarianteInventarioDemo[] {
  const escenario = escenarioDe(indice);
  const fecha = sumarDias(FECHA_ENTRADA, indice);
  if (indice % 5 !== 0) {
    return [crearVariante(NOMBRE_VARIANTE_UNICA, null, escenario, costo, fecha)];
  }
  const variantes = [
    crearVariante('Pequeño', `${codigo}-P`, escenario, costo, fecha),
    crearVariante('Mediano', `${codigo}-M`, 'normal', costo, sumarDias(fecha, 1)),
    crearVariante('Grande', `${codigo}-G`, 'bajo', costo + 500, sumarDias(fecha, 2)),
  ];
  if (indice % 10 === 0) {
    variantes.push(crearVariante('Descontinuada', `${codigo}-D`, 'bajo', costo, fecha, false));
  }
  return variantes;
}

function crearVarianteConHistorial(
  nombre: string,
  codigo: string,
  totalMovimientos: number,
  costoBase: number,
  desfaseHoras: number,
): VarianteInventarioDemo {
  const movimientos: MovimientoInventarioDemo[] = [];
  let stock = 0;
  let costoPromedio = new Prisma.Decimal(0);
  let fecha = new Date(FECHA_HISTORIAL.getTime() + desfaseHoras * HORA_MS);
  for (let paso = 0; paso < totalMovimientos; paso++) {
    if (paso > 0 && paso % 10 !== 9) {
      fecha = sumarDias(fecha, 3 + (paso % 4));
    }
    if (paso % 3 === 2 && stock > 0) {
      const cantidad = Math.min(stock, 4 + (paso % 5) * 2);
      stock -= cantidad;
      movimientos.push({
        tipo: 'salida',
        cantidad: -cantidad,
        costoUnitario: costoPromedio.toNumber(),
        stockResultante: stock,
        motivo: `Despacho de demostración ${paso + 1}`,
        fecha,
      });
    } else {
      const cantidad = 10 + (paso % 4) * 5;
      const costoUnitario = costoBase + (paso % 5) * 150;
      costoPromedio = calcularCostoPromedio(
        stock,
        costoPromedio,
        cantidad,
        new Prisma.Decimal(costoUnitario),
      );
      stock += cantidad;
      movimientos.push({
        tipo: 'entrada',
        cantidad,
        costoUnitario,
        stockResultante: stock,
        motivo: `Compra de demostración ${paso + 1}`,
        fecha,
      });
    }
  }
  return {
    nombre,
    codigo,
    activo: true,
    escenario: 'normal',
    stockActual: stock,
    stockMinimo: MINIMO_ALTO,
    costoPromedio: costoPromedio.toNumber(),
    movimientos,
  };
}

export type PasoMovimientoDemo =
  | { tipo: 'entrada'; cantidad: number; costoUnitario: number; motivo: string }
  | { tipo: 'salida'; cantidad: number; motivo: string }
  | { tipo: 'ajuste'; stockContado: number; motivo: string };

export function simularMovimientos(
  pasos: PasoMovimientoDemo[],
  inicio: Date,
  stockReservado = 0,
): { movimientos: MovimientoInventarioDemo[]; stockActual: number; costoPromedio: number } {
  const movimientos: MovimientoInventarioDemo[] = [];
  let stock = 0;
  let promedio = new Prisma.Decimal(0);
  pasos.forEach(function (paso, indice) {
    const cantidad =
      paso.tipo === 'entrada'
        ? paso.cantidad
        : paso.tipo === 'salida'
          ? -paso.cantidad
          : paso.stockContado - stock;
    if (cantidad === 0) {
      throw new Error(`El paso ${indice + 1} no cambia el stock`);
    }
    if (stock + cantidad < stockReservado) {
      throw new Error(`El paso ${indice + 1} deja el stock por debajo de lo reservado`);
    }
    let costoUnitario = promedio.toNumber();
    if (paso.tipo === 'entrada') {
      costoUnitario = paso.costoUnitario;
      promedio = calcularCostoPromedio(
        stock,
        promedio,
        cantidad,
        new Prisma.Decimal(costoUnitario),
      );
    }
    stock += cantidad;
    movimientos.push({
      tipo: paso.tipo,
      cantidad,
      costoUnitario,
      stockResultante: stock,
      motivo: paso.motivo,
      fecha: sumarDias(inicio, indice * DIAS_ENTRE_AJUSTES),
    });
  });
  return { movimientos, stockActual: stock, costoPromedio: promedio.toNumber() };
}

function crearVarianteConAjustes(
  nombre: string,
  codigo: string,
  escenario: EscenarioStock,
  stockMinimo: number,
  pasos: PasoMovimientoDemo[],
  desfaseHoras: number,
): VarianteInventarioDemo {
  const resultado = simularMovimientos(
    pasos,
    new Date(FECHA_AJUSTES.getTime() + desfaseHoras * HORA_MS),
  );
  return {
    nombre,
    codigo,
    activo: true,
    escenario,
    stockMinimo,
    stockActual: resultado.stockActual,
    costoPromedio: resultado.costoPromedio,
    movimientos: resultado.movimientos,
  };
}

function crearProductoConAjustes(): ProductoInventarioDemo {
  return {
    codigo: CODIGO_AJUSTES,
    nombre: 'Demo Pintura con ajustes',
    categoria: CATEGORIAS[4],
    ubicacion: UBICACIONES[5],
    precio: 32000,
    descuentoPorcentaje: null,
    activo: true,
    manejaVariantes: true,
    variantes: [
      crearVarianteConAjustes(
        'Blanco',
        `${CODIGO_AJUSTES}-B`,
        'normal',
        MINIMO_NORMAL,
        [
          { tipo: 'entrada', cantidad: 30, costoUnitario: 18000, motivo: 'Compra de demostración' },
          { tipo: 'salida', cantidad: 5, motivo: 'Despacho de demostración' },
          { tipo: 'ajuste', stockContado: 28, motivo: 'Conteo físico: sobrante de 3 galones' },
          { tipo: 'entrada', cantidad: 20, costoUnitario: 21000, motivo: 'Compra de demostración' },
          { tipo: 'ajuste', stockContado: 40, motivo: 'Conteo físico: 8 galones dañados' },
          { tipo: 'salida', cantidad: 4, motivo: 'Despacho de demostración' },
        ],
        0,
      ),
      crearVarianteConAjustes(
        'Gris',
        `${CODIGO_AJUSTES}-G`,
        'bajo',
        MINIMO_NORMAL,
        [
          { tipo: 'entrada', cantidad: 6, costoUnitario: 19000, motivo: 'Compra de demostración' },
          { tipo: 'ajuste', stockContado: 0, motivo: 'Conteo físico: unidades perdidas' },
          { tipo: 'ajuste', stockContado: 4, motivo: 'Conteo físico: unidades encontradas' },
        ],
        6,
      ),
    ],
  };
}

function crearProductoConHistorial(): ProductoInventarioDemo {
  return {
    codigo: CODIGO_HISTORIAL,
    nombre: 'Demo Arroz con historial',
    categoria: CATEGORIAS[1],
    ubicacion: UBICACIONES[0],
    precio: 9000,
    descuentoPorcentaje: null,
    activo: true,
    manejaVariantes: true,
    variantes: [
      crearVarianteConHistorial('Blanco', `${CODIGO_HISTORIAL}-B`, 36, 4000, 0),
      crearVarianteConHistorial('Integral', `${CODIGO_HISTORIAL}-I`, 20, 4800, 5),
    ],
  };
}

const DESCUENTOS_DEMO = new Map<number, number>([
  [0, 10],
  [4, 15],
  [9, 12.5],
  [13, 33.33],
]);

export function generarInventarioDemo(): PlanInventarioDemo {
  const productos = NOMBRES.map(function (nombre, indice): ProductoInventarioDemo {
    const codigo = `DEMO-${PRIMER_CODIGO + indice}`;
    const precio = 2000 + indice * 750;
    const variantes = crearVariantes(indice, codigo, Math.round(precio * 0.6));
    return {
      codigo,
      nombre,
      categoria: CATEGORIAS[indice % CATEGORIAS.length],
      ubicacion: indice % 7 === 3 ? null : UBICACIONES[indice % UBICACIONES.length],
      precio,
      descuentoPorcentaje: DESCUENTOS_DEMO.get(indice) ?? null,
      activo: indice < TOTAL_VISIBLES,
      manejaVariantes: variantes.length > 1,
      variantes,
    };
  });
  return {
    categorias: CATEGORIAS,
    ubicaciones: UBICACIONES,
    productos: [...productos, crearProductoConHistorial(), crearProductoConAjustes()],
    fechaPrecio: FECHA_PRECIO,
  };
}

async function resolverCategorias(
  tx: Prisma.TransactionClient,
  nombres: string[],
): Promise<Map<string, number>> {
  const ids = new Map<string, number>();
  for (const nombre of nombres) {
    const existente = await tx.categoria.findFirst({
      where: { nombre: { equals: nombre, mode: 'insensitive' } },
    });
    ids.set(
      nombre,
      existente
        ? existente.id
        : (await tx.categoria.create({ data: { empresaId: EMPRESA_INICIAL_ID, nombre } })).id,
    );
  }
  return ids;
}

async function resolverUbicaciones(
  tx: Prisma.TransactionClient,
  ubicaciones: PlanInventarioDemo['ubicaciones'],
): Promise<Map<string, number>> {
  const ids = new Map<string, number>();
  for (const datos of ubicaciones) {
    const existente = await tx.ubicacion.findUnique({
      where: { empresaId_cuarto_caja: { empresaId: EMPRESA_INICIAL_ID, ...datos } },
    });
    if (!existente) {
      await tx.cuarto.upsert({
        where: { empresaId_nombre: { empresaId: EMPRESA_INICIAL_ID, nombre: datos.cuarto } },
        update: {},
        create: { empresaId: EMPRESA_INICIAL_ID, nombre: datos.cuarto },
      });
    }
    ids.set(
      `${datos.cuarto}|${datos.caja}`,
      existente
        ? existente.id
        : (await tx.ubicacion.create({ data: { ...datos, empresaId: EMPRESA_INICIAL_ID } })).id,
    );
  }
  return ids;
}

async function crearVarianteDemo(
  tx: Prisma.TransactionClient,
  productoId: number,
  datos: VarianteInventarioDemo,
  usuarioId: number,
): Promise<void> {
  const variante = await tx.variante.create({
    data: {
      empresaId: EMPRESA_INICIAL_ID,
      productoId,
      nombre: datos.nombre,
      codigo: datos.codigo,
      activo: datos.activo,
      stockActual: datos.stockActual,
      stockMinimo: datos.stockMinimo,
      stockReservado: 0,
      costoPromedio: datos.costoPromedio,
    },
  });
  for (const movimiento of datos.movimientos) {
    await tx.movimientoInventario.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        varianteId: variante.id,
        usuarioId,
        tipo: TipoMovimiento[movimiento.tipo],
        cantidad: movimiento.cantidad,
        costoUnitario: movimiento.costoUnitario,
        stockResultante: movimiento.stockResultante,
        motivo: movimiento.motivo,
        fecha: movimiento.fecha,
      },
    });
  }
}

export async function sembrarInventarioDemo(
  tx: Prisma.TransactionClient,
  usuarioId: number,
): Promise<void> {
  const plan = generarInventarioDemo();
  const codigos = plan.productos.map(function (producto) {
    return producto.codigo;
  });
  const existentes = new Map(
    (await tx.producto.findMany({ where: { codigo: { in: codigos } } })).map(function (producto) {
      return [producto.codigo, producto.nombre] as const;
    }),
  );
  for (const producto of plan.productos) {
    const nombre = existentes.get(producto.codigo);
    if (nombre !== undefined && nombre !== producto.nombre) {
      throw new Error(
        `El código ${producto.codigo} ya pertenece a otro producto; no se crearon los datos de demostración.`,
      );
    }
  }
  const pendientes = plan.productos.filter(function (producto) {
    return !existentes.has(producto.codigo);
  });
  if (pendientes.length === 0) {
    return;
  }
  const categorias = await resolverCategorias(tx, plan.categorias);
  const ubicaciones = await resolverUbicaciones(tx, plan.ubicaciones);
  for (const datos of pendientes) {
    const producto = await tx.producto.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        codigo: datos.codigo,
        nombre: datos.nombre,
        categoriaId: categorias.get(datos.categoria) as number,
        ubicacionId: datos.ubicacion
          ? (ubicaciones.get(`${datos.ubicacion.cuarto}|${datos.ubicacion.caja}`) as number)
          : null,
        manejaVariantes: datos.manejaVariantes,
        activo: datos.activo,
        descuentoPorcentaje: datos.descuentoPorcentaje,
      },
    });
    await tx.precio.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        productoId: producto.id,
        precio: datos.precio,
        vigenteDesde: plan.fechaPrecio,
        usuarioId,
      },
    });
    for (const variante of datos.variantes) {
      await crearVarianteDemo(tx, producto.id, variante, usuarioId);
    }
  }
}
