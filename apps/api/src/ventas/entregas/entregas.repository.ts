import { Injectable } from '@nestjs/common';
import { EstadoPedido, type Prisma, type Rol } from '../../generated/prisma/client';
import type { Transaccion } from '../../inventario/movimientos/movimientos.repository';
import { PrismaService } from '../../prisma/prisma.service';
import { empresaExigida } from '../../comun/contexto/contexto-peticion';
import {
  SELECCION_PERMISOS_DEL_ROL,
  type UsuarioConPermisosDelRol,
} from '../../comun/permisos/permisos';

const SELECCION_ENTREGA = {
  numero: true,
  estado: true,
  creadoEn: true,
  fechaEntrega: true,
  nota: true,
  cliente: { select: { id: true, nombre: true, telefono: true, direccion: true } },
  detalles: {
    orderBy: { id: 'asc' },
    select: {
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

export type FilaEntrega = Prisma.PedidoGetPayload<{ select: typeof SELECCION_ENTREGA }>;

const SELECCION_DESPACHO = {
  ...SELECCION_ENTREGA,
  distribuidor: { select: { id: true, nombre: true } },
} satisfies Prisma.PedidoSelect;

export type FilaDespacho = Prisma.PedidoGetPayload<{ select: typeof SELECCION_DESPACHO }>;

export interface CandidatoRepartidor extends UsuarioConPermisosDelRol {
  id: number;
  nombre: string;
  rol: Rol;
}

const ORDEN_ENTREGAS: Prisma.PedidoOrderByWithRelationInput[] = [
  { creadoEn: 'asc' },
  { numero: 'asc' },
];

@Injectable()
export class EntregasRepository {
  constructor(private readonly prisma: PrismaService) {}

  listarDisponibles(): Promise<FilaEntrega[]> {
    return this.prisma.enEmpresa(function (tx) {
      return tx.pedido.findMany({
        where: { empresaId: empresaExigida(), estado: EstadoPedido.empacado, distribuidorId: null },
        select: SELECCION_ENTREGA,
        orderBy: ORDEN_ENTREGAS,
      });
    });
  }

  buscarAsignacion(
    tx: Transaccion,
    id: number,
  ): Promise<{ estado: EstadoPedido; distribuidorId: number | null }> {
    return tx.pedido.findUniqueOrThrow({
      where: { id, empresaId: empresaExigida() },
      select: { estado: true, distribuidorId: true },
    });
  }

  buscarCandidatoRepartidor(
    tx: Transaccion,
    id: number,
  ): Promise<(CandidatoRepartidor & { activo: boolean }) | null> {
    return tx.usuario.findUnique({
      where: { id, empresaId: empresaExigida() },
      select: {
        id: true,
        nombre: true,
        rol: true,
        activo: true,
        ...SELECCION_PERMISOS_DEL_ROL,
      },
    });
  }

  buscarDespacho(tx: Transaccion, id: number): Promise<FilaDespacho> {
    return tx.pedido.findUniqueOrThrow({
      where: { id, empresaId: empresaExigida() },
      select: SELECCION_DESPACHO,
    });
  }

  async asignar(tx: Transaccion, id: number, distribuidorId: number | null): Promise<void> {
    await tx.pedido.update({
      where: { id, empresaId: empresaExigida() },
      data: { distribuidorId },
    });
  }

  async iniciarReparto(tx: Transaccion, id: number): Promise<void> {
    await tx.pedido.update({
      where: { id, empresaId: empresaExigida() },
      data: { estado: EstadoPedido.en_reparto },
    });
  }

  buscarLineasEntrega(
    tx: Transaccion,
    pedidoId: number,
  ): Promise<{ varianteId: number; cantidad: number; costoUnitario: Prisma.Decimal }[]> {
    return tx.pedidoDetalle.findMany({
      where: { empresaId: empresaExigida(), pedidoId },
      select: { varianteId: true, cantidad: true, costoUnitario: true },
      orderBy: { id: 'asc' },
    });
  }

  async marcarEntregado(tx: Transaccion, id: number, fecha: Date): Promise<void> {
    await tx.pedido.update({
      where: { id, empresaId: empresaExigida() },
      data: { estado: EstadoPedido.entregado, fechaEntrega: fecha },
    });
  }

  buscarEntrega(tx: Transaccion, id: number): Promise<FilaEntrega> {
    return tx.pedido.findUniqueOrThrow({
      where: { id, empresaId: empresaExigida() },
      select: SELECCION_ENTREGA,
    });
  }

  listarAsignadas(distribuidorId: number): Promise<FilaEntrega[]> {
    return this.prisma.enEmpresa(function (tx) {
      return tx.pedido.findMany({
        where: {
          empresaId: empresaExigida(),
          distribuidorId,
          estado: { in: [EstadoPedido.empacado, EstadoPedido.en_reparto] },
        },
        select: SELECCION_ENTREGA,
        orderBy: ORDEN_ENTREGAS,
      });
    });
  }

  listarAsignadosDespacho(): Promise<FilaDespacho[]> {
    return this.prisma.enEmpresa(function (tx) {
      return tx.pedido.findMany({
        where: {
          empresaId: empresaExigida(),
          distribuidorId: { not: null },
          estado: { in: [EstadoPedido.empacado, EstadoPedido.en_reparto] },
        },
        select: SELECCION_DESPACHO,
        orderBy: ORDEN_ENTREGAS,
      });
    });
  }

  listarCandidatosRepartidor(): Promise<CandidatoRepartidor[]> {
    return this.prisma.enEmpresa(function (tx) {
      return tx.usuario.findMany({
        where: { empresaId: empresaExigida(), activo: true },
        select: {
          id: true,
          nombre: true,
          rol: true,
          ...SELECCION_PERMISOS_DEL_ROL,
        },
        orderBy: [{ nombre: 'asc' }, { id: 'asc' }],
      });
    });
  }
}
