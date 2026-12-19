import { Injectable } from '@nestjs/common';
import type { EstadoDevolucion, EstadoFactura, Prisma } from '../../generated/prisma/client';
import type { Transaccion } from '../../inventario/movimientos/movimientos.repository';
import { PrismaService } from '../../prisma/prisma.service';
import { empresaExigida } from '../../comun/contexto/contexto-peticion';

const SELECCION_BASE = {
  id: true,
  creadoEn: true,
  estado: true,
  cantidad: true,
  motivo: true,
  montoCredito: true,
  fechaResolucion: true,
  resueltoPor: { select: { id: true, nombre: true } },
  pedidoDetalle: {
    select: {
      varianteId: true,
      cantidad: true,
      precioUnitario: true,
      pedido: {
        select: {
          numero: true,
          estado: true,
          cliente: { select: { id: true, nombre: true } },
        },
      },
      variante: {
        select: {
          nombre: true,
          codigo: true,
          producto: { select: { codigo: true, nombre: true, manejaVariantes: true } },
        },
      },
    },
  },
} satisfies Prisma.DevolucionSelect;

const SELECCION_DEVOLUCION = {
  ...SELECCION_BASE,
  _count: { select: { fotos: true } },
} satisfies Prisma.DevolucionSelect;

const SELECCION_DETALLE = {
  ...SELECCION_BASE,
  fotos: { orderBy: { id: 'asc' }, select: { id: true, url: true } },
} satisfies Prisma.DevolucionSelect;

export type FilaDevolucionBase = Prisma.DevolucionGetPayload<{
  select: typeof SELECCION_BASE;
}>;

export type FilaDevolucion = Prisma.DevolucionGetPayload<{
  select: typeof SELECCION_DEVOLUCION;
}>;

export type FilaDetalleDevolucion = Prisma.DevolucionGetPayload<{
  select: typeof SELECCION_DETALLE;
}>;

const SELECCION_PEDIDO_DEVOLUCION = {
  numero: true,
  estado: true,
  creadoEn: true,
  fechaEntrega: true,
  cliente: { select: { id: true, nombre: true } },
  detalles: {
    orderBy: { id: 'asc' },
    select: {
      id: true,
      varianteId: true,
      cantidad: true,
      variante: {
        select: {
          nombre: true,
          codigo: true,
          producto: { select: { codigo: true, nombre: true, manejaVariantes: true } },
        },
      },
    },
  },
} satisfies Prisma.PedidoSelect;

export type FilaPedidoDevolucion = Prisma.PedidoGetPayload<{
  select: typeof SELECCION_PEDIDO_DEVOLUCION;
}>;

export interface FilaOpcionPedido {
  numero: number;
  fechaEntrega: Date | null;
  clienteId: number;
  clienteNombre: string;
}

export interface ConsultaPedidosEntregados {
  texto: string | null;
  saltar: number;
  tomar: number;
}

export interface DevolucionBloqueada {
  id: number;
  estado: EstadoDevolucion;
  cantidad: number;
  precioUnitario: Prisma.Decimal;
  varianteId: number;
  pedidoId: number;
}

export interface FacturaBloqueada {
  id: number;
  estado: EstadoFactura;
  saldo: Prisma.Decimal;
}

export interface DatosResolucion {
  estado: EstadoDevolucion;
  montoCredito: Prisma.Decimal;
  resueltoPorId: number;
  fechaResolucion: Date;
}

export interface ConsultaDevoluciones {
  estado?: EstadoDevolucion;
  saltar: number;
  tomar: number;
}

@Injectable()
export class DevolucionesRepository {
  constructor(private readonly prisma: PrismaService) {}

  listar(consulta: ConsultaDevoluciones): Promise<[FilaDevolucion[], number]> {
    const where: Prisma.DevolucionWhereInput = {
      empresaId: empresaExigida(),
      estado: consulta.estado,
    };
    return this.prisma.enEmpresaPorLotes(function (cliente) {
      return [
        cliente.devolucion.findMany({
          where,
          select: SELECCION_DEVOLUCION,
          orderBy: [{ creadoEn: 'desc' }, { id: 'desc' }],
          skip: consulta.saltar,
          take: consulta.tomar,
        }),
        cliente.devolucion.count({ where }),
      ];
    });
  }

  buscar(id: number, tx?: Transaccion): Promise<FilaDetalleDevolucion | null> {
    return this.prisma.conTransaccion(tx, async function (cliente) {
      return cliente.devolucion.findUnique({
        where: { id, empresaId: empresaExigida() },
        select: SELECCION_DETALLE,
      });
    });
  }

  async buscarPedidosEntregados(
    consulta: ConsultaPedidosEntregados,
  ): Promise<[FilaOpcionPedido[], number]> {
    const texto = consulta.texto;
    const empresaId = empresaExigida();
    const [filas, conteo] = await this.prisma.enEmpresaPorLotes(function (cliente) {
      return [
        cliente.$queryRaw<FilaOpcionPedido[]>`
        SELECT
          p.numero,
          p.fecha_entrega AS "fechaEntrega",
          c.id AS "clienteId",
          c.nombre AS "clienteNombre"
        FROM pedidos p
        JOIN clientes c ON c.empresa_id = p.empresa_id AND c.id = p.cliente_id
        WHERE p.empresa_id = ${empresaId}
          AND p.estado = 'entregado'
          AND (${texto}::text IS NULL OR strpos(lower(c.nombre), lower(${texto}::text)) > 0)
        ORDER BY p.fecha_entrega DESC NULLS LAST, p.numero DESC
        LIMIT ${consulta.tomar} OFFSET ${consulta.saltar}`,
        cliente.$queryRaw<{ total: number }[]>`
        SELECT count(*)::int AS total
        FROM pedidos p
        JOIN clientes c ON c.empresa_id = p.empresa_id AND c.id = p.cliente_id
        WHERE p.empresa_id = ${empresaId}
          AND p.estado = 'entregado'
          AND (${texto}::text IS NULL OR strpos(lower(c.nombre), lower(${texto}::text)) > 0)`,
      ];
    });
    return [filas, conteo[0].total];
  }

  buscarPedidoParaDevolucion(numero: number): Promise<FilaPedidoDevolucion | null> {
    return this.prisma.enEmpresa(function (tx) {
      return tx.pedido.findUnique({
        where: { empresaId_numero: { empresaId: empresaExigida(), numero } },
        select: SELECCION_PEDIDO_DEVOLUCION,
      });
    });
  }

  async sumarComprometidoPorLinea(pedidoDetalleIds: number[]): Promise<Map<number, number>> {
    if (pedidoDetalleIds.length === 0) {
      return new Map();
    }
    const grupos = await this.prisma.enEmpresa(function (tx) {
      return tx.devolucion.groupBy({
        by: ['pedidoDetalleId'],
        where: {
          empresaId: empresaExigida(),
          pedidoDetalleId: { in: pedidoDetalleIds },
          estado: { in: ['pendiente', 'aprobada'] },
        },
        _sum: { cantidad: true },
      });
    });
    return new Map(
      grupos.map(function (grupo) {
        return [grupo.pedidoDetalleId, grupo._sum.cantidad ?? 0] as const;
      }),
    );
  }

  buscarLinea(
    tx: Transaccion,
    pedidoId: number,
    pedidoDetalleId: number,
  ): Promise<{ id: number; cantidad: number } | null> {
    return tx.pedidoDetalle.findFirst({
      where: { id: pedidoDetalleId, pedidoId, empresaId: empresaExigida() },
      select: { id: true, cantidad: true },
    });
  }

  async sumarComprometido(tx: Transaccion, pedidoDetalleId: number): Promise<number> {
    const resultado = await tx.devolucion.aggregate({
      where: {
        empresaId: empresaExigida(),
        pedidoDetalleId,
        estado: { in: ['pendiente', 'aprobada'] },
      },
      _sum: { cantidad: true },
    });
    return resultado._sum.cantidad ?? 0;
  }

  async crear(
    tx: Transaccion,
    datos: { pedidoDetalleId: number; cantidad: number; motivo: string },
  ): Promise<number> {
    const creada = await tx.devolucion.create({
      data: { ...datos, empresaId: empresaExigida() },
      select: { id: true },
    });
    return creada.id;
  }

  async buscarParaFotos(
    id: number,
  ): Promise<{ estado: EstadoDevolucion; fotos: number; numeroPedido: number } | null> {
    const fila = await this.prisma.enEmpresa(function (tx) {
      return tx.devolucion.findUnique({
        where: { id, empresaId: empresaExigida() },
        select: {
          estado: true,
          _count: { select: { fotos: true } },
          pedidoDetalle: { select: { pedido: { select: { numero: true } } } },
        },
      });
    });
    return fila
      ? {
          estado: fila.estado,
          fotos: fila._count.fotos,
          numeroPedido: fila.pedidoDetalle.pedido.numero,
        }
      : null;
  }

  contarFotos(tx: Transaccion, devolucionId: number): Promise<number> {
    return tx.devolucionFoto.count({ where: { empresaId: empresaExigida(), devolucionId } });
  }

  buscarFoto(
    tx: Transaccion,
    devolucionId: number,
    fotoId: number,
  ): Promise<{ id: number; url: string } | null> {
    return tx.devolucionFoto.findFirst({
      where: { id: fotoId, devolucionId, empresaId: empresaExigida() },
      select: { id: true, url: true },
    });
  }

  async eliminarFoto(tx: Transaccion, fotoId: number): Promise<void> {
    await tx.devolucionFoto.delete({ where: { id: fotoId, empresaId: empresaExigida() } });
  }

  async crearFoto(
    tx: Transaccion,
    devolucionId: number,
    url: string,
    bytes: number,
  ): Promise<void> {
    await tx.devolucionFoto.create({
      data: { empresaId: empresaExigida(), devolucionId, url, bytes },
    });
  }

  async buscarNumeroPedido(tx: Transaccion, id: number): Promise<number | null> {
    const fila = await tx.devolucion.findUnique({
      where: { id, empresaId: empresaExigida() },
      select: { pedidoDetalle: { select: { pedido: { select: { numero: true } } } } },
    });
    return fila ? fila.pedidoDetalle.pedido.numero : null;
  }

  async bloquear(tx: Transaccion, id: number): Promise<DevolucionBloqueada | null> {
    const filas = await tx.$queryRaw<DevolucionBloqueada[]>`
      SELECT
        d.id,
        d.estado,
        d.cantidad,
        pd.precio_unitario AS "precioUnitario",
        pd.variante_id AS "varianteId",
        pd.pedido_id AS "pedidoId"
      FROM devoluciones d
      JOIN pedido_detalles pd ON pd.empresa_id = d.empresa_id AND pd.id = d.pedido_detalle_id
      WHERE d.empresa_id = ${empresaExigida()} AND d.id = ${id}
      FOR UPDATE OF d`;
    return filas[0] ?? null;
  }

  async bloquearFactura(tx: Transaccion, pedidoId: number): Promise<FacturaBloqueada | null> {
    const filas = await tx.$queryRaw<FacturaBloqueada[]>`
      SELECT id, estado, saldo
      FROM facturas
      WHERE empresa_id = ${empresaExigida()} AND pedido_id = ${pedidoId}
      FOR UPDATE`;
    return filas[0] ?? null;
  }

  async actualizarSaldo(
    tx: Transaccion,
    facturaId: number,
    saldo: Prisma.Decimal,
    estado: EstadoFactura,
  ): Promise<void> {
    await tx.factura.update({
      where: { id: facturaId, empresaId: empresaExigida() },
      data: { saldo, estado },
    });
  }

  async resolver(tx: Transaccion, id: number, datos: DatosResolucion): Promise<void> {
    await tx.devolucion.update({ where: { id, empresaId: empresaExigida() }, data: datos });
  }
}
