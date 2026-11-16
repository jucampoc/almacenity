import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  FiltroMovimientos,
  MovimientoHistorial,
  MovimientoRegistrado,
  PaginaMovimientos,
  SolicitudRegistrarAjuste,
  SolicitudRegistrarEntrada,
  SolicitudRegistrarSalida,
  TipoMovimiento,
} from '@almacenity/tipos';
import { Origen, Prisma } from '../../generated/prisma/client';
import { calcularCostoPromedio } from './costo-promedio';
import { decodificarCursor, paginar, rangoFechas } from './historial';
import {
  MovimientosRepository,
  type MovimientoConRelaciones,
  type Transaccion,
  type VarianteBloqueada,
} from './movimientos.repository';

export interface LineaMovimiento {
  varianteId: number;
  tipo: TipoMovimiento;
  cantidad: number;
  stockObjetivo?: number;
  costoUnitario?: number;
  motivo?: string;
  pedidoId?: number;
  permitirInactiva?: boolean;
}

export interface ContextoMovimiento {
  usuarioId: number;
  origen: Origen;
}

export const MOTIVO_ENTRADA = 'Entrada de mercancía';

interface EstadoVariante {
  variante: VarianteBloqueada;
  stockActual: number;
  costoPromedio: Prisma.Decimal;
}

interface ResultadoLinea {
  cantidad: number;
  stockActual: number;
  costoPromedio: Prisma.Decimal;
  costoUnitario: Prisma.Decimal | null;
}

export function nombreVariante(variante: VarianteBloqueada): string {
  return variante.manejaVariantes
    ? `${variante.productoNombre} (${variante.nombre})`
    : variante.productoNombre;
}

function permiteInactiva(linea: LineaMovimiento): boolean {
  return linea.permitirInactiva === true || (linea.tipo === 'ajuste' && linea.stockObjetivo === 0);
}

function validarVariantes(lineas: LineaMovimiento[], bloqueadas: VarianteBloqueada[]): void {
  for (const linea of lineas) {
    const variante = bloqueadas.find(function (fila) {
      return fila.id === linea.varianteId;
    });
    if (!variante) {
      throw new BadRequestException(`La variante ${linea.varianteId} no existe`);
    }
    if (permiteInactiva(linea)) {
      continue;
    }
    if (!variante.productoActivo) {
      throw new BadRequestException(`El producto ${variante.productoNombre} está inactivo`);
    }
    if (!variante.activa) {
      throw new BadRequestException(
        `La variante ${variante.nombre} del producto ${variante.productoNombre} está inactiva`,
      );
    }
  }
}

function calcularSiguiente(estado: EstadoVariante, linea: LineaMovimiento): ResultadoLinea {
  const variante = estado.variante;
  let cantidad = linea.cantidad;
  if (linea.stockObjetivo !== undefined) {
    cantidad = linea.stockObjetivo - estado.stockActual;
    if (cantidad === 0) {
      throw new BadRequestException(
        `${nombreVariante(variante)} ya tiene ${estado.stockActual} unidades; no hay diferencia que ajustar`,
      );
    }
  }

  const stockActual = estado.stockActual + cantidad;
  if (stockActual < 0) {
    throw new BadRequestException(
      `No hay stock suficiente de ${nombreVariante(variante)}: quedan ${estado.stockActual}`,
    );
  }
  if (stockActual < variante.stockReservado) {
    throw new BadRequestException(
      `Solo hay ${estado.stockActual - variante.stockReservado} unidades disponibles de ${nombreVariante(variante)}; ${variante.stockReservado} están reservadas para pedidos`,
    );
  }

  if (linea.tipo === 'entrada') {
    if (cantidad <= 0) {
      throw new BadRequestException('La cantidad de una entrada debe ser positiva');
    }
    const costoUnitario = new Prisma.Decimal(linea.costoUnitario ?? 0);
    return {
      cantidad,
      stockActual,
      costoPromedio: calcularCostoPromedio(
        estado.stockActual,
        estado.costoPromedio,
        cantidad,
        costoUnitario,
      ),
      costoUnitario,
    };
  }
  return {
    cantidad,
    stockActual,
    costoPromedio: estado.costoPromedio,
    costoUnitario:
      linea.costoUnitario === undefined
        ? estado.costoPromedio
        : new Prisma.Decimal(linea.costoUnitario),
  };
}

export const LIMITE_HISTORIAL = 50;

export function aMovimientoHistorial(
  movimiento: MovimientoConRelaciones,
  manejaVariantes: boolean,
): MovimientoHistorial {
  return {
    id: movimiento.id,
    fecha: movimiento.fecha.toISOString(),
    tipo: movimiento.tipo,
    cantidad: movimiento.cantidad,
    variante: manejaVariantes
      ? { id: movimiento.variante.id, nombre: movimiento.variante.nombre }
      : null,
    costoUnitario: movimiento.costoUnitario === null ? null : Number(movimiento.costoUnitario),
    stockResultante: movimiento.stockResultante,
    motivo: movimiento.motivo,
    usuario: { id: movimiento.usuario.id, nombre: movimiento.usuario.nombre },
    origen: movimiento.origen,
    pedidoId: movimiento.pedidoId,
  };
}

@Injectable()
export class MovimientosService {
  constructor(private readonly repositorio: MovimientosRepository) {}

  async aplicarMovimientos(
    tx: Transaccion,
    lineas: LineaMovimiento[],
    contexto: ContextoMovimiento,
  ): Promise<MovimientoRegistrado[]> {
    const ids = [
      ...new Set(
        lineas.map(function (linea) {
          return linea.varianteId;
        }),
      ),
    ].sort(function (a, b) {
      return a - b;
    });
    const bloqueadas = await this.repositorio.bloquearVariantes(tx, ids);
    validarVariantes(lineas, bloqueadas);

    const estados = new Map<number, EstadoVariante>();
    for (const variante of bloqueadas) {
      estados.set(variante.id, {
        variante,
        stockActual: variante.stockActual,
        costoPromedio: new Prisma.Decimal(variante.costoPromedio),
      });
    }

    const registrados: MovimientoRegistrado[] = [];
    for (const linea of lineas) {
      const estado = estados.get(linea.varianteId) as EstadoVariante;
      const siguiente = calcularSiguiente(estado, linea);
      await this.repositorio.actualizarStock(
        tx,
        linea.varianteId,
        siguiente.stockActual,
        siguiente.costoPromedio,
      );
      const movimiento = await this.repositorio.crearMovimiento(tx, {
        varianteId: linea.varianteId,
        usuarioId: contexto.usuarioId,
        tipo: linea.tipo,
        cantidad: siguiente.cantidad,
        costoUnitario: siguiente.costoUnitario,
        stockResultante: siguiente.stockActual,
        motivo: linea.motivo ?? null,
        pedidoId: linea.pedidoId ?? null,
        origen: contexto.origen,
      });
      estado.stockActual = siguiente.stockActual;
      estado.costoPromedio = siguiente.costoPromedio;
      registrados.push({
        id: movimiento.id,
        varianteId: linea.varianteId,
        producto: {
          id: estado.variante.productoId,
          codigo: estado.variante.productoCodigo,
          nombre: estado.variante.productoNombre,
        },
        variante: estado.variante.nombre,
        tipo: linea.tipo,
        cantidad: movimiento.cantidad,
        costoUnitario: movimiento.costoUnitario === null ? null : Number(movimiento.costoUnitario),
        stockResultante: movimiento.stockResultante,
        costoPromedioResultante: siguiente.costoPromedio.toNumber(),
        fecha: movimiento.fecha.toISOString(),
      });
    }
    return registrados;
  }

  registrarEntrada(
    solicitud: SolicitudRegistrarEntrada,
    usuarioId: number,
  ): Promise<MovimientoRegistrado[]> {
    const motivo = solicitud.nota?.trim() || MOTIVO_ENTRADA;
    const lineas: LineaMovimiento[] = solicitud.lineas.map(function (linea) {
      return {
        varianteId: linea.varianteId,
        tipo: 'entrada',
        cantidad: linea.cantidad,
        costoUnitario: linea.costoUnitario,
        motivo,
      };
    });
    return this.ejecutar(lineas, usuarioId);
  }

  registrarSalida(
    solicitud: SolicitudRegistrarSalida,
    usuarioId: number,
  ): Promise<MovimientoRegistrado[]> {
    const lineas = solicitud.lineas.map(function (linea): LineaMovimiento {
      return {
        varianteId: linea.varianteId,
        tipo: 'salida',
        cantidad: -linea.cantidad,
        motivo: solicitud.motivo.trim(),
      };
    });
    return this.ejecutar(lineas, usuarioId);
  }

  registrarAjuste(
    solicitud: SolicitudRegistrarAjuste,
    usuarioId: number,
  ): Promise<MovimientoRegistrado[]> {
    const vistas = new Set<number>();
    for (const linea of solicitud.lineas) {
      if (vistas.has(linea.varianteId)) {
        return Promise.reject(
          new BadRequestException(
            `La variante ${linea.varianteId} aparece más de una vez en el ajuste`,
          ),
        );
      }
      vistas.add(linea.varianteId);
    }
    const lineas = solicitud.lineas.map(function (linea): LineaMovimiento {
      return {
        varianteId: linea.varianteId,
        tipo: 'ajuste',
        cantidad: 0,
        stockObjetivo: linea.stockContado,
        motivo: solicitud.motivo.trim(),
      };
    });
    return this.ejecutar(lineas, usuarioId);
  }

  private ejecutar(lineas: LineaMovimiento[], usuarioId: number): Promise<MovimientoRegistrado[]> {
    const aplicar = this.aplicarMovimientos.bind(this);
    return this.repositorio.enTransaccion(function (tx) {
      return aplicar(tx, lineas, { usuarioId, origen: Origen.persona });
    });
  }

  async listarHistorial(productoId: number, filtro: FiltroMovimientos): Promise<PaginaMovimientos> {
    const cursor = filtro.cursor ? decodificarCursor(filtro.cursor) : null;
    const fecha = rangoFechas(filtro.desde, filtro.hasta);
    const limite = filtro.limite ?? LIMITE_HISTORIAL;
    const producto = await this.repositorio.buscarProductoHistorial(productoId);
    if (!producto) {
      throw new NotFoundException('El producto no existe');
    }
    const idsProducto = producto.variantes.map(function (variante) {
      return variante.id;
    });
    if (filtro.varianteId !== undefined && !idsProducto.includes(filtro.varianteId)) {
      throw new BadRequestException('La variante no pertenece al producto');
    }
    const filas = await this.repositorio.listarHistorial({
      varianteIds: filtro.varianteId !== undefined ? [filtro.varianteId] : idsProducto,
      tipo: filtro.tipo,
      fecha,
      cursor,
      cantidad: limite + 1,
    });
    const { pagina, siguienteCursor } = paginar(filas, limite);
    return {
      movimientos: pagina.map(function (movimiento) {
        return aMovimientoHistorial(movimiento, producto.manejaVariantes);
      }),
      siguienteCursor,
    };
  }
}
