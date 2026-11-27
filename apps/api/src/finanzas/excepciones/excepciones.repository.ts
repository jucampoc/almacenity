import { Injectable } from '@nestjs/common';
import type {
  CustodiaExcepcionPago,
  MedioPago,
  Prisma,
  ResultadoExcepcionPago,
  Rol,
  TipoEventoExcepcionPago,
} from '../../generated/prisma/client';
import type { Transaccion } from '../../inventario/movimientos/movimientos.repository';
import { PrismaService } from '../../prisma/prisma.service';
import { empresaExigida } from '../../comun/contexto/contexto-peticion';
import {
  SELECCION_PERMISOS_DEL_ROL,
  type UsuarioConPermisosDelRol,
} from '../../comun/permisos/permisos';

const PERSONA = { select: { id: true, nombre: true } } as const;

const SELECCION_EXCEPCION = {
  id: true,
  version: true,
  estado: true,
  custodia: true,
  custodioId: true,
  resultado: true,
  abiertaEn: true,
  cargaInicial: true,
  cerradaEn: true,
  custodio: PERSONA,
  abiertaPor: PERSONA,
  cerradaPor: PERSONA,
  pago: {
    select: {
      id: true,
      monto: true,
      medio: true,
      fecha: true,
      confirmado: true,
      cuadreId: true,
      recibidoPorId: true,
      recibidoPor: PERSONA,
    },
  },
  factura: {
    select: {
      numero: true,
      pedido: { select: { numero: true, cliente: { select: { nombre: true } } } },
    },
  },
  _count: { select: { eventos: true } },
} satisfies Prisma.ExcepcionPagoSelect;

export type FilaExcepcion = Prisma.ExcepcionPagoGetPayload<{
  select: typeof SELECCION_EXCEPCION;
}>;

const SELECCION_DETALLE_EXCEPCION = {
  ...SELECCION_EXCEPCION,
  eventos: {
    orderBy: { id: 'asc' },
    select: {
      id: true,
      tipo: true,
      custodiaResultante: true,
      nota: true,
      referencia: true,
      fechaHecho: true,
      creadoEn: true,
      registradoPor: PERSONA,
      entregadoPor: PERSONA,
      recibidoPor: PERSONA,
      custodioResultante: PERSONA,
    },
  },
  reembolso: {
    select: {
      id: true,
      monto: true,
      medioSalida: true,
      fechaDevolucion: true,
      referencia: true,
      creadoEn: true,
      entregadoPor: PERSONA,
      registradoPor: PERSONA,
    },
  },
} satisfies Prisma.ExcepcionPagoSelect;

export type FilaDetalleExcepcion = Prisma.ExcepcionPagoGetPayload<{
  select: typeof SELECCION_DETALLE_EXCEPCION;
}>;

const SELECCION_EVENTO_EXISTENTE = {
  id: true,
  excepcionId: true,
  tipo: true,
  registradoPorId: true,
  entregadoPorId: true,
  recibidoPorId: true,
  custodiaResultante: true,
  custodioResultanteId: true,
  nota: true,
  referencia: true,
  fechaHecho: true,
  reembolso: { select: { medioSalida: true } },
} satisfies Prisma.ExcepcionPagoEventoSelect;

export type EventoExistente = Prisma.ExcepcionPagoEventoGetPayload<{
  select: typeof SELECCION_EVENTO_EXISTENTE;
}>;

export interface UsuarioElegible extends UsuarioConPermisosDelRol {
  id: number;
  rol: Rol;
  activo: boolean;
}

export interface DatosEvento {
  excepcionId: number;
  tipo: TipoEventoExcepcionPago;
  registradoPorId: number;
  entregadoPorId: number | null;
  recibidoPorId: number | null;
  custodiaResultante: CustodiaExcepcionPago | null;
  custodioResultanteId: number | null;
  nota: string;
  referencia: string | null;
  fechaHecho: Date;
  claveIdempotencia: string;
}

export interface DatosReembolso {
  pagoId: number;
  excepcionId: number;
  eventoId: number;
  monto: Prisma.Decimal;
  medioSalida: MedioPago;
  entregadoPorId: number;
  registradoPorId: number;
  fechaDevolucion: Date;
  referencia: string | null;
}

export interface CambioExcepcion {
  custodia: CustodiaExcepcionPago;
  custodioId: number | null;
  cierre: { resultado: ResultadoExcepcionPago; cerradaPorId: number; cerradaEn: Date } | null;
}

@Injectable()
export class ExcepcionesRepository {
  constructor(private readonly prisma: PrismaService) {}

  buscarDetalle(id: number, tx?: Transaccion): Promise<FilaDetalleExcepcion | null> {
    return this.prisma.conTransaccion(tx, async function (cliente) {
      return cliente.excepcionPago.findUnique({
        where: { id, empresaId: empresaExigida() },
        select: SELECCION_DETALLE_EXCEPCION,
      });
    });
  }

  enTransaccion<T>(operacion: (tx: Transaccion) => Promise<T>): Promise<T> {
    return this.prisma.enEmpresa(operacion);
  }

  async bloquearClave(tx: Transaccion, clave: string): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${clave}, 3))`;
  }

  buscarEventoPorClave(clave: string, tx?: Transaccion): Promise<EventoExistente | null> {
    return this.prisma.conTransaccion(tx, async function (cliente) {
      return cliente.excepcionPagoEvento.findUnique({
        where: { claveIdempotencia: clave },
        select: SELECCION_EVENTO_EXISTENTE,
      });
    });
  }

  async bloquearExcepcion(tx: Transaccion, id: number): Promise<boolean> {
    const filas = await tx.$queryRaw<{ id: number }[]>`
      SELECT id FROM excepciones_pago
      WHERE empresa_id = ${empresaExigida()} AND id = ${id}
      FOR UPDATE`;
    return filas.length > 0;
  }

  buscarUsuario(tx: Transaccion, id: number): Promise<UsuarioElegible | null> {
    return tx.usuario.findUnique({
      where: { id, empresaId: empresaExigida() },
      select: {
        id: true,
        rol: true,
        activo: true,
        ...SELECCION_PERMISOS_DEL_ROL,
      },
    });
  }

  crearEvento(tx: Transaccion, datos: DatosEvento): Promise<{ id: number }> {
    return tx.excepcionPagoEvento.create({
      data: { ...datos, empresaId: empresaExigida() },
      select: { id: true },
    });
  }

  async crearReembolso(tx: Transaccion, datos: DatosReembolso): Promise<void> {
    await tx.reembolsoPago.create({ data: { ...datos, empresaId: empresaExigida() } });
  }

  async actualizarExcepcion(tx: Transaccion, id: number, cambio: CambioExcepcion): Promise<void> {
    await tx.excepcionPago.update({
      where: { id, empresaId: empresaExigida() },
      data: {
        custodia: cambio.custodia,
        custodioId: cambio.custodioId,
        version: { increment: 1 },
        ...(cambio.cierre
          ? {
              estado: 'cerrada',
              resultado: cambio.cierre.resultado,
              cerradaPorId: cambio.cierre.cerradaPorId,
              cerradaEn: cambio.cierre.cerradaEn,
            }
          : {}),
      },
    });
  }
}
