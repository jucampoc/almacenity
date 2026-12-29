import { OPCIONES_TRANSACCION_LARGA } from '../comun/configuracion/esperas-postgresql';
import { Injectable } from '@nestjs/common';
import type { ClienteFiltroPedidos } from '@almacenity/tipos';
import { EstadoPedido, Origen, Prisma, type CatalogoMayorista } from '../generated/prisma/client';
import { leerCatalogoMayorista } from '../inventario/mayorista/mayorista.repository';
import type { RangoFechas } from '../inventario/movimientos/historial';
import type { Transaccion } from '../inventario/movimientos/movimientos.repository';
import { PrismaService } from '../prisma/prisma.service';
import { empresaExigida } from '../comun/contexto/contexto-peticion';
import { siguienteNumero } from './numeracion';
import { SELECCION_CLIENTE } from './clientes/clientes.repository';
import {
  SELECCION_CREDITOS_APROBADOS,
  SELECCION_CUOTAS_PERSISTIDAS,
} from './facturas/facturas.repository';

const INCLUSION_PEDIDO = {
  detalles: {
    orderBy: { id: 'asc' },
    select: {
      varianteId: true,
      cantidad: true,
      precioUnitario: true,
      variante: {
        select: {
          nombre: true,
          producto: { select: { codigo: true, nombre: true, manejaVariantes: true } },
        },
      },
    },
  },
} satisfies Prisma.PedidoInclude;

export type PedidoConDetalles = Prisma.PedidoGetPayload<{ include: typeof INCLUSION_PEDIDO }>;

const INCLUSION_CREACION = {
  ...INCLUSION_PEDIDO,
  cliente: { select: SELECCION_CLIENTE },
} satisfies Prisma.PedidoInclude;

export type PedidoCreado = Prisma.PedidoGetPayload<{ include: typeof INCLUSION_CREACION }>;

const INCLUSION_DETALLE = {
  ...INCLUSION_PEDIDO,
  cliente: { select: { usuarioId: true } },
  factura: {
    select: {
      numero: true,
      fecha: true,
      formaPago: true,
      fechaVencimiento: true,
      total: true,
      saldo: true,
      estado: true,
    },
  },
} satisfies Prisma.PedidoInclude;

export type PedidoConFactura = Prisma.PedidoGetPayload<{ include: typeof INCLUSION_DETALLE }>;

const INCLUSION_MI_PEDIDO = {
  ...INCLUSION_DETALLE,
  factura: {
    select: {
      ...INCLUSION_DETALLE.factura.select,
      periodicidadCuotas: true,
      numeroCuotas: true,
      fechaInicioCuotas: true,
      cuotas: SELECCION_CUOTAS_PERSISTIDAS,
      pagos: { select: { monto: true, medio: true, confirmado: true } },
      pedido: { select: { detalles: { select: { devoluciones: SELECCION_CREDITOS_APROBADOS } } } },
    },
  },
} satisfies Prisma.PedidoInclude;

export type MiPedidoConCuotas = Prisma.PedidoGetPayload<{ include: typeof INCLUSION_MI_PEDIDO }>;

const INCLUSION_GESTION = {
  ...INCLUSION_DETALLE,
  detalles: {
    orderBy: { id: 'asc' },
    select: {
      ...INCLUSION_PEDIDO.detalles.select,
      id: true,
      costoUnitario: true,
    },
  },
  cliente: { select: SELECCION_CLIENTE },
  creadoPor: { select: { id: true, nombre: true } },
  canceladoPor: { select: { id: true, nombre: true } },
} satisfies Prisma.PedidoInclude;

export type PedidoGestion = Prisma.PedidoGetPayload<{ include: typeof INCLUSION_GESTION }>;

export interface PedidoBloqueado {
  id: number;
  empresaId: number;
  estado: EstadoPedido;
  clienteId: number;
  creadoPorId: number;
}

export interface CambiosEdicion {
  actualizar: { varianteId: number; cantidad: number }[];
  crear: DetalleNuevo[];
  borrar: number[];
  total: Prisma.Decimal;
  nota: string | null;
}

export interface DatosCancelacion {
  motivo: string | null;
  canceladoPorId: number;
  fecha: Date;
}

const SELECCION_RESUMEN = {
  id: true,
  numero: true,
  creadoEn: true,
  estado: true,
  total: true,
  _count: { select: { detalles: true } },
} satisfies Prisma.PedidoSelect;

export type PedidoResumido = Prisma.PedidoGetPayload<{ select: typeof SELECCION_RESUMEN }>;

export interface ConsultaMisPedidos {
  clienteId: number;
  estado?: EstadoPedido;
  saltar: number;
  tomar: number;
}

const SELECCION_RESUMEN_EMPLEADO = {
  ...SELECCION_RESUMEN,
  mayorista: true,
  cliente: { select: { id: true, nombre: true } },
} satisfies Prisma.PedidoSelect;

export type PedidoResumidoEmpleado = Prisma.PedidoGetPayload<{
  select: typeof SELECCION_RESUMEN_EMPLEADO;
}>;

export interface ConsultaPedidosEmpleado {
  estado?: EstadoPedido;
  clienteId?: number;
  creadoPorId?: number;
  fecha: RangoFechas;
  saltar: number;
  tomar: number;
}

export interface UnidadesPedido {
  pedidoId: number;
  unidades: number;
}

export interface ClienteDeUsuario {
  id: number;
  empresaId: number;
  activo: boolean;
}

export interface DescuentoProducto {
  id: number;
  descuentoPorcentaje: Prisma.Decimal | null;
  precioMayorista: Prisma.Decimal | null;
}

export interface PrecioProducto {
  productoId: number;
  precio: Prisma.Decimal;
  vigenteDesde: Date;
}

export interface DetalleNuevo {
  varianteId: number;
  cantidad: number;
  precioUnitario: Prisma.Decimal;
  costoUnitario: Prisma.Decimal;
}

export interface DatosPedidoNuevo {
  empresaId: number;
  numero: number;
  clienteId: number;
  creadoPorId: number;
  total: Prisma.Decimal;
  nota: string | null;
  claveIdempotencia: string;
  mayorista: boolean;
  origen: Origen;
  detalles: DetalleNuevo[];
}

@Injectable()
export class VentasRepository {
  constructor(private readonly prisma: PrismaService) {}

  enTransaccion<T>(operacion: (tx: Transaccion) => Promise<T>): Promise<T> {
    return this.prisma.enEmpresa(operacion, OPCIONES_TRANSACCION_LARGA);
  }

  buscarClienteDeUsuario(usuarioId: number, tx?: Transaccion): Promise<ClienteDeUsuario | null> {
    return this.prisma.conTransaccion(tx, async function (cliente) {
      if (tx) {
        await cliente.$executeRaw`
          SELECT id FROM clientes
          WHERE empresa_id = ${empresaExigida()} AND usuario_id = ${usuarioId}
          FOR KEY SHARE`;
      }
      return cliente.cliente.findUnique({
        where: { usuarioId, empresaId: empresaExigida() },
        select: { id: true, empresaId: true, activo: true },
      });
    });
  }

  async bloquearClave(tx: Transaccion, clave: string): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${clave}, 0))`;
  }

  buscarClientePorId(id: number, tx: Transaccion): Promise<ClienteDeUsuario | null> {
    return tx.cliente.findUnique({
      where: { id, empresaId: empresaExigida() },
      select: { id: true, empresaId: true, activo: true },
    });
  }

  buscarPedidoPorClave(claveIdempotencia: string, tx?: Transaccion): Promise<PedidoCreado | null> {
    return this.prisma.conTransaccion(tx, async function (cliente) {
      return cliente.pedido.findUnique({
        where: { claveIdempotencia },
        include: INCLUSION_CREACION,
      });
    });
  }

  buscarPreciosVigentes(
    tx: Transaccion,
    productoIds: number[],
    ahora: Date,
  ): Promise<PrecioProducto[]> {
    return tx.precio.findMany({
      where: {
        empresaId: empresaExigida(),
        productoId: { in: productoIds },
        vigenteDesde: { lte: ahora },
      },
      select: { productoId: true, precio: true, vigenteDesde: true },
    });
  }

  buscarDescuentos(tx: Transaccion, productoIds: number[]): Promise<DescuentoProducto[]> {
    return tx.producto.findMany({
      where: { empresaId: empresaExigida(), id: { in: productoIds } },
      select: { id: true, descuentoPorcentaje: true, precioMayorista: true },
    });
  }

  buscarCatalogoMayorista(tx: Transaccion): Promise<CatalogoMayorista | null> {
    return leerCatalogoMayorista(tx, empresaExigida());
  }

  siguienteNumeroPedido(tx: Transaccion, empresaId: number): Promise<number> {
    return siguienteNumero(tx, 'pedidos', empresaId);
  }

  crearPedido(tx: Transaccion, datos: DatosPedidoNuevo): Promise<PedidoCreado> {
    return tx.pedido.create({
      data: {
        empresaId: datos.empresaId,
        numero: datos.numero,
        clienteId: datos.clienteId,
        creadoPorId: datos.creadoPorId,
        total: datos.total,
        nota: datos.nota,
        claveIdempotencia: datos.claveIdempotencia,
        mayorista: datos.mayorista,
        origen: datos.origen,
        detalles: { create: datos.detalles },
      },
      include: INCLUSION_CREACION,
    });
  }

  listarPedidosCliente(consulta: ConsultaMisPedidos): Promise<[PedidoResumido[], number]> {
    const where: Prisma.PedidoWhereInput = {
      empresaId: empresaExigida(),
      clienteId: consulta.clienteId,
      estado: consulta.estado,
    };
    return this.prisma.enEmpresaPorLotes(function (cliente) {
      return [
        cliente.pedido.findMany({
          where,
          select: SELECCION_RESUMEN,
          orderBy: [{ creadoEn: 'desc' }, { numero: 'desc' }],
          skip: consulta.saltar,
          take: consulta.tomar,
        }),
        cliente.pedido.count({ where }),
      ];
    });
  }

  listarPedidosEmpleado(
    consulta: ConsultaPedidosEmpleado,
  ): Promise<[PedidoResumidoEmpleado[], number]> {
    const where: Prisma.PedidoWhereInput = {
      empresaId: empresaExigida(),
      estado: consulta.estado,
      clienteId: consulta.clienteId,
      creadoPorId: consulta.creadoPorId,
      creadoEn: consulta.fecha,
    };
    return this.prisma.enEmpresaPorLotes(function (cliente) {
      return [
        cliente.pedido.findMany({
          where,
          select: SELECCION_RESUMEN_EMPLEADO,
          orderBy: [{ creadoEn: 'desc' }, { numero: 'desc' }],
          skip: consulta.saltar,
          take: consulta.tomar,
        }),
        cliente.pedido.count({ where }),
      ];
    });
  }

  buscarClientesConPedidos(
    texto: string | null,
    creadoPorId: number | null,
  ): Promise<ClienteFiltroPedidos[]> {
    const empresaId = empresaExigida();
    return this.prisma.enEmpresa(function (tx) {
      return tx.$queryRaw<ClienteFiltroPedidos[]>`
      SELECT c.id, c.nombre
      FROM clientes c
      WHERE c.empresa_id = ${empresaId}
        AND (${texto}::text IS NULL OR strpos(lower(c.nombre), lower(${texto}::text)) > 0)
        AND EXISTS (
          SELECT 1 FROM pedidos p
          WHERE p.empresa_id = c.empresa_id AND p.cliente_id = c.id
            AND (${creadoPorId}::int IS NULL OR p.creado_por = ${creadoPorId}::int)
        )`;
    });
  }

  buscarClienteConPedidos(
    id: number,
    creadoPorId: number | null,
  ): Promise<ClienteFiltroPedidos | null> {
    return this.prisma.enEmpresa(function (tx) {
      return tx.cliente.findFirst({
        where: {
          id,
          empresaId: empresaExigida(),
          pedidos: { some: creadoPorId === null ? {} : { creadoPorId } },
        },
        select: { id: true, nombre: true },
      });
    });
  }

  async sumarUnidades(pedidoIds: number[]): Promise<UnidadesPedido[]> {
    const grupos = await this.prisma.enEmpresa(function (tx) {
      return tx.pedidoDetalle.groupBy({
        by: ['pedidoId'],
        where: { empresaId: empresaExigida(), pedidoId: { in: pedidoIds } },
        _sum: { cantidad: true },
      });
    });
    return grupos.map(function (grupo) {
      return { pedidoId: grupo.pedidoId, unidades: grupo._sum.cantidad ?? 0 };
    });
  }

  buscarPedidoCliente(numero: number, clienteId: number): Promise<MiPedidoConCuotas | null> {
    return this.prisma.enEmpresa(
      function (tx) {
        return tx.pedido.findFirst({
          where: { empresaId: empresaExigida(), numero, clienteId },
          include: INCLUSION_MI_PEDIDO,
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  contarPendientes(creadoPorId: number | null): Promise<number> {
    return this.prisma.enEmpresa(function (tx) {
      return tx.pedido.count({
        where: {
          empresaId: empresaExigida(),
          estado: 'pendiente',
          ...(creadoPorId === null ? {} : { creadoPorId }),
        },
      });
    });
  }

  async bloquearPedido(tx: Transaccion, numero: number): Promise<PedidoBloqueado | null> {
    const filas = await tx.$queryRaw<PedidoBloqueado[]>`
      SELECT id, empresa_id AS "empresaId", estado, cliente_id AS "clienteId", creado_por AS "creadoPorId"
      FROM pedidos
      WHERE empresa_id = ${empresaExigida()} AND numero = ${numero}
      FOR UPDATE`;
    return filas[0] ?? null;
  }

  buscarPedidoGestion(
    filtro: { id: number } | { numero: number },
    tx?: Transaccion,
  ): Promise<PedidoGestion | null> {
    return this.prisma.conTransaccion(tx, async function (cliente) {
      return cliente.pedido.findUnique({
        where:
          'numero' in filtro
            ? { empresaId_numero: { empresaId: empresaExigida(), numero: filtro.numero } }
            : { id: filtro.id, empresaId: empresaExigida() },
        include: INCLUSION_GESTION,
      });
    });
  }

  async aplicarEdicion(
    tx: Transaccion,
    pedidoId: number,
    cambios: CambiosEdicion,
  ): Promise<PedidoGestion> {
    const empresaId = empresaExigida();
    if (cambios.borrar.length > 0) {
      await tx.pedidoDetalle.deleteMany({
        where: { empresaId, pedidoId, varianteId: { in: cambios.borrar } },
      });
    }
    for (const linea of cambios.actualizar) {
      await tx.pedidoDetalle.update({
        where: { pedidoId_varianteId: { pedidoId, varianteId: linea.varianteId }, empresaId },
        data: { cantidad: linea.cantidad },
      });
    }
    return tx.pedido.update({
      where: { id: pedidoId, empresaId },
      data: {
        total: cambios.total,
        nota: cambios.nota,
        detalles: { create: cambios.crear },
      },
      include: INCLUSION_GESTION,
    });
  }

  cancelarPedido(
    tx: Transaccion,
    pedidoId: number,
    datos: DatosCancelacion,
  ): Promise<PedidoGestion> {
    return tx.pedido.update({
      where: { id: pedidoId, empresaId: empresaExigida() },
      data: {
        estado: 'cancelado',
        motivoCancelacion: datos.motivo,
        canceladoPorId: datos.canceladoPorId,
        fechaCancelacion: datos.fecha,
      },
      include: INCLUSION_GESTION,
    });
  }
}
