import { BadRequestException, Injectable } from '@nestjs/common';
import type {
  MovimientoRegistrado,
  SolicitudRegistrarEntrada,
  TipoMovimiento,
} from '@almacenity/tipos';
import { Origen, Prisma } from '../../generated/prisma/client';
import { calcularCostoPromedio } from './costo-promedio';
import {
  MovimientosRepository,
  type Transaccion,
  type VarianteBloqueada,
} from './movimientos.repository';

export interface LineaMovimiento {
  varianteId: number;
  tipo: TipoMovimiento;
  cantidad: number;
  costoUnitario?: number;
  motivo?: string;
  pedidoId?: number;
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

function validarVariantes(ids: number[], bloqueadas: VarianteBloqueada[]): void {
  for (const id of ids) {
    const variante = bloqueadas.find(function (fila) {
      return fila.id === id;
    });
    if (!variante) {
      throw new BadRequestException(`La variante ${id} no existe`);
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

function calcularSiguiente(
  estado: EstadoVariante,
  linea: LineaMovimiento,
): { stockActual: number; costoPromedio: Prisma.Decimal } {
  const stockActual = estado.stockActual + linea.cantidad;
  if (stockActual < 0) {
    throw new BadRequestException(
      `No hay stock suficiente de ${estado.variante.productoNombre}: quedan ${estado.stockActual}`,
    );
  }
  if (linea.tipo === 'entrada') {
    if (linea.cantidad <= 0) {
      throw new BadRequestException('La cantidad de una entrada debe ser positiva');
    }
    const costoUnitario = new Prisma.Decimal(linea.costoUnitario ?? 0);
    return {
      stockActual,
      costoPromedio: calcularCostoPromedio(
        estado.stockActual,
        estado.costoPromedio,
        linea.cantidad,
        costoUnitario,
      ),
    };
  }
  return { stockActual, costoPromedio: estado.costoPromedio };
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
    validarVariantes(ids, bloqueadas);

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
        cantidad: linea.cantidad,
        costoUnitario:
          linea.costoUnitario === undefined ? null : new Prisma.Decimal(linea.costoUnitario),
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
    const aplicar = this.aplicarMovimientos.bind(this);
    return this.repositorio.enTransaccion(function (tx) {
      return aplicar(tx, lineas, { usuarioId, origen: Origen.persona });
    });
  }
}
