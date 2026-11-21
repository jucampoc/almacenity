import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { MOTIVO_PAGO_EN_REVISION } from '@almacenity/tipos';
import type {
  CobroFactura,
  DetalleCuadre,
  FiltroCuadres,
  PaginaCuadres,
  ResumenCuadre,
  EfectivoPendiente,
  EfectivoPendienteRepartidor,
  FacturaPorCobrar,
  FacturaPorCobrarListada,
  FacturaCompletada,
  FiltroHistorialCobros,
  PaginaHistorialCobros,
  PagoHistorialCobro,
  FiltroFacturasCompletadas,
  PaginaFacturasCompletadas,
  FiltroFacturasPorCobrar,
  FiltroTransferenciasPendientes,
  PaginaFacturasPorCobrar,
  PaginaTransferenciasPendientes,
  PagoEnRevision,
  PagosEnRevision,
  PagoRegistrado,
  Permiso,
  RepartidorConCuadres,
  RespuestaConfirmarTransferencia,
  RespuestaRegistrarPago,
  SolicitudRegistrarPago,
  TransferenciaPendiente,
} from '@almacenity/tipos';
import { fechaEnZona } from '../comun/fechas/zona-horaria';
import { MENSAJE_SIN_PERMISO } from '../comun/mensajes';
import { tienePermiso } from '../comun/permisos/permisos';
import { restriccionUnica, violaRestriccionUnica } from '../comun/prisma/restriccion-unica';
import { rangoFechas } from '../inventario/movimientos/historial';
import { interpretarBusqueda } from '../ventas/clientes/clientes.service';
import { calcularEstadoDeCuotas } from '../ventas/facturas/cuotas';
import {
  aEstadoDePlanCuotas,
  movimientosDeCuotas,
  tienePlanCuotas,
} from '../ventas/facturas/facturas.mapeo';
import { Prisma } from '../generated/prisma/client';
import type { Transaccion } from '../inventario/movimientos/movimientos.repository';
import {
  FinanzasRepository,
  type FilaCobroFactura,
  type FilaEfectivoPendiente,
  type FilaFacturaListada,
  type FilaFacturaCompletada,
  type FilaPagoHistorial,
  type FilaFacturaPorCobrar,
  type FilaPagoEnRevision,
  type FilaDetalleCuadre,
  type FilaResumenCuadre,
  type FilaPago,
  type FilaPagoExistente,
  type FilaTransferenciaPendiente,
} from './finanzas.repository';
import { estadoDelPago } from './excepciones/reglas-excepciones';

const POR_PAGINA_FACTURAS_POR_COBRAR = 20;
const POR_PAGINA_HISTORIAL_COBROS = 20;
const POR_PAGINA_TRANSFERENCIAS = 20;
const POR_PAGINA_CUADRES = 20;
const ORDEN_NATURAL = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });
const MAXIMO_NUMERO = 2147483647;
const PERMISO_VER_TODOS_COBROS: Permiso = 'cobros.ver_todos';
const PERMISO_REGISTRAR_COBROS: Permiso = 'cobros.registrar';
const PERMISO_REGISTRAR_TODOS_COBROS: Permiso = 'cobros.registrar_todos';
const PERMISO_CONFIRMAR_PAGOS: Permiso = 'pagos.confirmar';
export const MENSAJE_FACTURA_NO_COBRABLE = 'La factura no existe o no está entre tus cobros';
export const MENSAJE_FACTURA_SIN_SALDO =
  'La factura no existe, está anulada o no tiene saldo por cobrar';
export const MENSAJE_FACTURA_NO_VIGENTE = 'La factura no existe o está anulada';
export const MENSAJE_PAGO_INEXISTENTE = 'El pago no existe';
export const MENSAJE_CUADRE_INEXISTENTE = 'El cuadre no existe';
export const MENSAJE_SOLO_TRANSFERENCIAS =
  'Solo se confirman transferencias; el efectivo queda confirmado al registrarlo';
export const MENSAJE_FACTURA_ANULADA = 'La factura de esta transferencia está anulada';
export const MENSAJE_FACTURA_PAGADA = 'La factura de esta transferencia ya está pagada';
export const MENSAJE_CUADRES_RETIRADOS =
  'Ya no se registran cuadres de efectivo: el efectivo queda confirmado al registrar el pago';

const PESOS = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

export function mensajePagoExcedido(disponible: Prisma.Decimal): string {
  return `El pago supera lo que falta por cobrar de la factura (${PESOS.format(disponible.toNumber())})`;
}

export function mensajeMotivoObligatorio(numero: number, porCobrar: Prisma.Decimal): string {
  return `El pago es menor que lo que falta por cobrar de la cuota ${numero} (${PESOS.format(porCobrar.toNumber())}); indica el motivo`;
}

export const MENSAJE_CLAVE_PAGO_REUTILIZADA =
  'La clave de idempotencia ya se usó en otro pago con datos distintos';

export interface ResultadoRegistrarPago {
  respuesta: RespuestaRegistrarPago;
  creado: boolean;
}

function aPagoRegistrado(pago: FilaPago): PagoRegistrado {
  return {
    id: pago.id,
    monto: pago.monto.toNumber(),
    medio: pago.medio,
    confirmado: pago.confirmado,
    fecha: pago.fecha.toISOString(),
    motivo: pago.motivo,
  };
}

export function normalizarNotaPago(nota: string | null | undefined): string | null {
  return nota?.trim() || null;
}

function esMismoPago(
  existente: FilaPagoExistente,
  numero: number,
  solicitud: SolicitudRegistrarPago,
  usuarioId: number,
): boolean {
  return (
    existente.recibidoPorId === usuarioId &&
    existente.factura.numero === numero &&
    existente.medio === solicitud.medio &&
    existente.monto.equals(new Prisma.Decimal(solicitud.monto)) &&
    existente.nota === normalizarNotaPago(solicitud.nota) &&
    existente.motivo === normalizarNotaPago(solicitud.motivo)
  );
}

async function resolverReintento(
  existente: FilaPagoExistente,
  numero: number,
  solicitud: SolicitudRegistrarPago,
  usuarioId: number,
  tx: Transaccion | undefined,
  repositorio: FinanzasRepository,
): Promise<ResultadoRegistrarPago> {
  if (!esMismoPago(existente, numero, solicitud, usuarioId)) {
    throw new ConflictException(MENSAJE_CLAVE_PAGO_REUTILIZADA);
  }
  return {
    respuesta: {
      pago: aPagoRegistrado(existente),
      factura: aFacturaPorCobrar(await repositorio.buscarFacturaPorCobrar(existente.facturaId, tx)),
    },
    creado: false,
  };
}

export function mensajeSaldoInsuficiente(saldo: Prisma.Decimal, monto: Prisma.Decimal): string {
  return `El saldo actual de la factura (${PESOS.format(saldo.toNumber())}) no alcanza para cubrir la transferencia de ${PESOS.format(monto.toNumber())}`;
}

function respuestaConfirmacion(
  id: number,
  monto: Prisma.Decimal,
  numero: number,
  saldo: Prisma.Decimal,
  estado: RespuestaConfirmarTransferencia['factura']['estado'],
): RespuestaConfirmarTransferencia {
  return {
    pago: { id, monto: monto.toNumber(), confirmado: true },
    factura: { numero, saldo: saldo.toNumber(), estado },
  };
}

export function agruparEfectivoPendiente(filas: FilaEfectivoPendiente[]): EfectivoPendiente {
  const grupos = new Map<number, { datos: EfectivoPendienteRepartidor; suma: Prisma.Decimal }>();
  for (const fila of filas) {
    let grupo = grupos.get(fila.recibidoPor.id);
    if (!grupo) {
      grupo = {
        datos: {
          repartidor: { id: fila.recibidoPor.id, nombre: fila.recibidoPor.nombre },
          montoEsperado: 0,
          cantidadPagos: 0,
          pagos: [],
        },
        suma: new Prisma.Decimal(0),
      };
      grupos.set(fila.recibidoPor.id, grupo);
    }
    grupo.suma = grupo.suma.plus(fila.monto);
    grupo.datos.pagos.push({
      id: fila.id,
      monto: fila.monto.toNumber(),
      fecha: fila.fecha.toISOString(),
      factura: { numero: fila.factura.numero },
      pedido: { numero: fila.factura.pedido.numero },
      cliente: { nombre: fila.factura.pedido.cliente.nombre },
    });
  }
  return {
    repartidores: [...grupos.values()].map(function (grupo) {
      return {
        ...grupo.datos,
        montoEsperado: grupo.suma.toNumber(),
        cantidadPagos: grupo.datos.pagos.length,
      };
    }),
  };
}

export function aResumenCuadre(fila: FilaResumenCuadre): ResumenCuadre {
  return {
    id: fila.id,
    fecha: fila.fecha.toISOString(),
    repartidor: { id: fila.distribuidor.id, nombre: fila.distribuidor.nombre },
    recibidoPor: { id: fila.recibidoPor.id, nombre: fila.recibidoPor.nombre },
    montoEsperado: fila.montoEsperado.toNumber(),
    montoEntregado: fila.montoEntregado.toNumber(),
    diferencia: fila.diferencia.toNumber(),
    cantidadPagos: fila._count.pagos,
  };
}

export function aDetalleCuadre(fila: FilaDetalleCuadre): DetalleCuadre {
  return {
    ...aResumenCuadre(fila),
    pagos: fila.pagos.map(function (pago) {
      return {
        id: pago.id,
        monto: pago.monto.toNumber(),
        fecha: pago.fecha.toISOString(),
        factura: { numero: pago.factura.numero },
        pedido: { numero: pago.factura.pedido.numero },
        cliente: { id: pago.factura.pedido.cliente.id, nombre: pago.factura.pedido.cliente.nombre },
        recibidoPor: { id: pago.recibidoPor.id, nombre: pago.recibidoPor.nombre },
        excepcion: pago.excepcion,
      };
    }),
  };
}

export function aPagoEnRevision(fila: FilaPagoEnRevision): PagoEnRevision {
  return {
    id: fila.id,
    monto: fila.monto.toNumber(),
    fecha: fila.fecha.toISOString(),
    factura: { numero: fila.factura.numero },
    pedido: { numero: fila.factura.pedido.numero },
    cliente: { nombre: fila.factura.pedido.cliente.nombre },
    recibidoPor: { id: fila.recibidoPor.id, nombre: fila.recibidoPor.nombre },
    motivo: MOTIVO_PAGO_EN_REVISION,
  };
}

export function aTransferenciaPendiente(fila: FilaTransferenciaPendiente): TransferenciaPendiente {
  return {
    id: fila.id,
    monto: fila.monto.toNumber(),
    fecha: fila.fecha.toISOString(),
    recibidoPor: { id: fila.recibidoPor.id, nombre: fila.recibidoPor.nombre },
    factura: { numero: fila.factura.numero, saldo: fila.factura.saldo.toNumber() },
    pedido: { numero: fila.factura.pedido.numero },
    cliente: { nombre: fila.factura.pedido.cliente.nombre },
  };
}

type BaseFacturaPorCobrar = Omit<FilaFacturaPorCobrar, 'pagos'>;

function armarFacturaPorCobrar(
  fila: BaseFacturaPorCobrar,
  pendientes: Prisma.Decimal,
): FacturaPorCobrar {
  const disponible = Prisma.Decimal.max(fila.saldo.minus(pendientes), 0);
  return {
    numero: fila.numero,
    fecha: fila.fecha.toISOString(),
    fechaVencimiento: fila.fechaVencimiento ? fila.fechaVencimiento.toISOString() : null,
    total: fila.total.toNumber(),
    saldo: fila.saldo.toNumber(),
    cliente: { id: fila.pedido.cliente.id, nombre: fila.pedido.cliente.nombre },
    pedido: { numero: fila.pedido.numero },
    pagosPendientes: pendientes.toNumber(),
    disponible: disponible.toNumber(),
  };
}

export function aFacturaPorCobrar(fila: FilaFacturaPorCobrar): FacturaPorCobrar {
  const pendientes = fila.pagos.reduce(function (suma, pago) {
    return suma.plus(pago.monto);
  }, new Prisma.Decimal(0));
  return armarFacturaPorCobrar(fila, pendientes);
}

interface PagoConEstado {
  monto: Prisma.Decimal;
  confirmado: boolean;
}

function pagosPendientes<T extends PagoConEstado>(pagos: T[]): T[] {
  return pagos.filter(function (pago) {
    return !pago.confirmado;
  });
}

function sumarAbonado(pagos: PagoConEstado[]): number {
  return pagos
    .reduce(function (suma, pago) {
      return pago.confirmado ? suma.plus(pago.monto) : suma;
    }, new Prisma.Decimal(0))
    .toNumber();
}

export function aFacturaListada(
  fila: FilaFacturaListada,
  puedeRegistrarCobro: boolean,
): FacturaPorCobrarListada {
  return {
    ...armarFacturaPorCobrar(fila, fila.pendientes),
    totalAbonado: fila.abonado.toNumber(),
    puedeRegistrarCobro,
  };
}

export function aFacturaCompletada(fila: FilaFacturaCompletada): FacturaCompletada {
  return {
    numero: fila.numero,
    fecha: fila.fecha.toISOString(),
    total: fila.total.toNumber(),
    totalAbonado: fila.abonado.toNumber(),
    cliente: { id: fila.pedido.cliente.id, nombre: fila.pedido.cliente.nombre },
    pedido: { numero: fila.pedido.numero },
  };
}

export function aPagoHistorialCobro(fila: FilaPagoHistorial): PagoHistorialCobro {
  return {
    id: fila.id,
    monto: fila.monto.toNumber(),
    medio: fila.medio,
    fecha: fila.fecha.toISOString(),
    nota: fila.nota,
    motivo: fila.motivo,
    estado: estadoDelPago(fila),
    factura: { numero: fila.factura.numero },
    pedido: { numero: fila.factura.pedido.numero },
    cliente: { id: fila.factura.pedido.cliente.id, nombre: fila.factura.pedido.cliente.nombre },
    recibidoPor: { id: fila.recibidoPor.id, nombre: fila.recibidoPor.nombre },
  };
}

export function aCobroFactura(fila: FilaCobroFactura, instante: Date): CobroFactura {
  const cuotas = aEstadoDePlanCuotas(fila, instante);
  return {
    ...aFacturaPorCobrar({ ...fila, pagos: pagosPendientes(fila.pagos) }),
    totalAbonado: sumarAbonado(fila.pagos),
    pagos: fila.pagos.map(function (pago) {
      return {
        id: pago.id,
        monto: pago.monto.toNumber(),
        medio: pago.medio,
        fecha: pago.fecha.toISOString(),
        estado: estadoDelPago(pago),
        recibidoPor: { id: pago.recibidoPor.id, nombre: pago.recibidoPor.nombre },
        nota: pago.nota,
        motivo: pago.motivo,
      };
    }),
    planCuotas: cuotas === null ? null : { ...cuotas.plan, referencia: cuotas.referencia },
  };
}

@Injectable()
export class FinanzasService {
  constructor(private readonly repositorio: FinanzasRepository) {}

  async listarFacturasPorCobrar(
    usuarioId: number,
    permisos: readonly string[],
    filtro: FiltroFacturasPorCobrar,
  ): Promise<PaginaFacturasPorCobrar> {
    const pagina = filtro.pagina ?? 1;
    const porPagina = filtro.porPagina ?? POR_PAGINA_FACTURAS_POR_COBRAR;
    const registraTodas = tienePermiso(permisos, PERMISO_REGISTRAR_TODOS_COBROS);
    const registraPropias = tienePermiso(permisos, PERMISO_REGISTRAR_COBROS);
    const clienteIds = await this.clientesBuscados(filtro.busqueda);
    const resultado = await this.repositorio.listarFacturasPorCobrar({
      distribuidorId: tienePermiso(permisos, PERMISO_VER_TODOS_COBROS) ? null : usuarioId,
      saltar: (pagina - 1) * porPagina,
      tomar: porPagina,
      fechaCorte: fechaEnZona(new Date()),
      clienteIds,
    });
    return {
      facturas: resultado.filas.map(function (fila) {
        return aFacturaListada(
          fila,
          registraTodas || (registraPropias && fila.pedido.distribuidorId === usuarioId),
        );
      }),
      total: resultado.total,
      pagina,
      porPagina,
      totalPaginas: Math.ceil(resultado.total / porPagina),
      resumen: {
        totalPorCobrar: resultado.saldo.toNumber(),
        antiguedadPromedioDias:
          resultado.antiguedadPromedio === null
            ? null
            : resultado.antiguedadPromedio.toDecimalPlaces(1).toNumber(),
      },
    };
  }

  async listarFacturasCompletadas(
    usuarioId: number,
    permisos: readonly string[],
    filtro: FiltroFacturasCompletadas,
  ): Promise<PaginaFacturasCompletadas> {
    const pagina = filtro.pagina ?? 1;
    const porPagina = filtro.porPagina ?? POR_PAGINA_FACTURAS_POR_COBRAR;
    const resultado = await this.repositorio.listarFacturasCompletadas({
      distribuidorId: tienePermiso(permisos, PERMISO_VER_TODOS_COBROS) ? null : usuarioId,
      clienteIds: await this.clientesBuscados(filtro.busqueda),
      saltar: (pagina - 1) * porPagina,
      tomar: porPagina,
    });
    return {
      facturas: resultado.filas.map(aFacturaCompletada),
      total: resultado.total,
      pagina,
      porPagina,
      totalPaginas: Math.ceil(resultado.total / porPagina),
      resumen: { totalAbonado: resultado.abonado.toNumber() },
    };
  }

  async listarHistorialCobros(
    usuarioId: number,
    permisos: readonly string[],
    filtro: FiltroHistorialCobros,
  ): Promise<PaginaHistorialCobros> {
    const pagina = filtro.pagina ?? 1;
    const porPagina = filtro.porPagina ?? POR_PAGINA_HISTORIAL_COBROS;
    const veTodos = tienePermiso(permisos, PERMISO_VER_TODOS_COBROS);
    const consultaCobros = veTodos || tienePermiso(permisos, PERMISO_REGISTRAR_COBROS);
    const transferenciasPendientes =
      filtro.medio === 'transferencia' && filtro.estado === 'pendiente';
    const confirmaTransferencias =
      transferenciasPendientes && tienePermiso(permisos, PERMISO_CONFIRMAR_PAGOS);
    if (!consultaCobros && !confirmaTransferencias) {
      throw new ForbiddenException(MENSAJE_SIN_PERMISO);
    }
    const [filas, total] = await this.repositorio.listarHistorialCobros({
      distribuidorId: veTodos || confirmaTransferencias ? null : usuarioId,
      clienteIds: await this.clientesBuscados(filtro.busqueda),
      medio: filtro.medio ?? null,
      estado: filtro.estado ?? null,
      saltar: (pagina - 1) * porPagina,
      tomar: porPagina,
    });
    return {
      pagos: filas.map(aPagoHistorialCobro),
      total,
      pagina,
      porPagina,
      totalPaginas: Math.ceil(total / porPagina),
    };
  }

  private async clientesBuscados(texto: string | undefined): Promise<number[] | null> {
    const busqueda = interpretarBusqueda(texto);
    if (busqueda.texto === null) {
      return null;
    }
    return this.repositorio.buscarClientesIds({
      texto: busqueda.texto,
      digitos: busqueda.digitos,
    });
  }

  async listarCuadres(filtro: FiltroCuadres): Promise<PaginaCuadres> {
    const fecha = rangoFechas(filtro.desde, filtro.hasta);
    const pagina = filtro.pagina ?? 1;
    const porPagina = filtro.porPagina ?? POR_PAGINA_CUADRES;
    const [filas, total] = await this.repositorio.listarCuadres({
      repartidorId: filtro.repartidorId,
      fecha,
      saltar: (pagina - 1) * porPagina,
      tomar: porPagina,
    });
    return {
      cuadres: filas.map(aResumenCuadre),
      total,
      pagina,
      porPagina,
      totalPaginas: Math.ceil(total / porPagina),
    };
  }

  async listarRepartidoresConCuadres(): Promise<RepartidorConCuadres[]> {
    const filas = await this.repositorio.listarRepartidoresConCuadres();
    return filas
      .map(function (fila) {
        return { id: fila.id, nombre: fila.nombre };
      })
      .sort(function (a, b) {
        return ORDEN_NATURAL.compare(a.nombre, b.nombre) || a.id - b.id;
      });
  }

  async obtenerCuadre(id: number): Promise<DetalleCuadre> {
    if (id < 1 || id > MAXIMO_NUMERO) {
      throw new NotFoundException(MENSAJE_CUADRE_INEXISTENTE);
    }
    const fila = await this.repositorio.buscarCuadre(id);
    if (!fila) {
      throw new NotFoundException(MENSAJE_CUADRE_INEXISTENTE);
    }
    return aDetalleCuadre(fila);
  }

  async listarTransferenciasEnRevision(): Promise<PagosEnRevision> {
    return {
      pagos: (await this.repositorio.listarTransferenciasEnRevision()).map(aPagoEnRevision),
    };
  }

  async listarEfectivoEnRevision(): Promise<PagosEnRevision> {
    return { pagos: (await this.repositorio.listarEfectivoEnRevision()).map(aPagoEnRevision) };
  }

  async listarEfectivoPendiente(): Promise<EfectivoPendiente> {
    return agruparEfectivoPendiente(await this.repositorio.listarEfectivoPendiente());
  }

  async listarTransferenciasPendientes(
    filtro: FiltroTransferenciasPendientes,
  ): Promise<PaginaTransferenciasPendientes> {
    const pagina = filtro.pagina ?? 1;
    const porPagina = filtro.porPagina ?? POR_PAGINA_TRANSFERENCIAS;
    const [filas, total] = await this.repositorio.listarTransferenciasPendientes({
      saltar: (pagina - 1) * porPagina,
      tomar: porPagina,
    });
    return {
      transferencias: filas.map(aTransferenciaPendiente),
      total,
      pagina,
      porPagina,
      totalPaginas: Math.ceil(total / porPagina),
    };
  }

  async registrarPago(
    numero: number,
    solicitud: SolicitudRegistrarPago,
    usuarioId: number,
    cualquierFactura = false,
  ): Promise<ResultadoRegistrarPago> {
    const mensajeNoCobrable = cualquierFactura
      ? MENSAJE_FACTURA_SIN_SALDO
      : MENSAJE_FACTURA_NO_COBRABLE;
    if (numero < 1 || numero > MAXIMO_NUMERO) {
      throw new NotFoundException(mensajeNoCobrable);
    }
    const repositorio = this.repositorio;
    const monto = new Prisma.Decimal(solicitud.monto);
    try {
      return await repositorio.enTransaccion(async function (tx) {
        await repositorio.bloquearClave(tx, solicitud.claveIdempotencia);
        const existente = await repositorio.buscarPagoPorClave(solicitud.claveIdempotencia, tx);
        if (existente) {
          return resolverReintento(existente, numero, solicitud, usuarioId, tx, repositorio);
        }
        const factura = cualquierFactura
          ? await repositorio.bloquearFacturaConSaldo(tx, numero)
          : await repositorio.bloquearFacturaCobrable(tx, numero, usuarioId);
        if (!factura) {
          throw new NotFoundException(mensajeNoCobrable);
        }
        const pendientes = await repositorio.sumarPagosPendientes(tx, factura.id);
        if (pendientes.plus(monto).greaterThan(factura.saldo)) {
          throw new ConflictException(
            mensajePagoExcedido(Prisma.Decimal.max(factura.saldo.minus(pendientes), 0)),
          );
        }
        const motivo = normalizarNotaPago(solicitud.motivo);
        const cuotas = await repositorio.buscarEstadoCuotas(tx, factura.id);
        if (tienePlanCuotas(cuotas)) {
          const referencia = calcularEstadoDeCuotas(
            cuotas.cuotas,
            movimientosDeCuotas(cuotas),
            new Date(),
          ).referencia;
          if (referencia && monto.lessThan(referencia.porCobrar) && motivo === null) {
            throw new BadRequestException(
              mensajeMotivoObligatorio(referencia.numero, referencia.porCobrar),
            );
          }
        }
        const esEfectivo = solicitud.medio === 'efectivo';
        const pago = await repositorio.crearPago(
          tx,
          {
            facturaId: factura.id,
            monto,
            medio: solicitud.medio,
            recibidoPorId: usuarioId,
            claveIdempotencia: solicitud.claveIdempotencia,
            nota: normalizarNotaPago(solicitud.nota),
            motivo,
          },
          esEfectivo ? usuarioId : null,
        );
        if (esEfectivo) {
          const saldo = factura.saldo.minus(monto);
          await repositorio.actualizarSaldo(
            tx,
            factura.id,
            saldo,
            saldo.isZero() ? 'pagada' : factura.estado,
          );
        }
        return {
          respuesta: {
            pago: aPagoRegistrado(pago),
            factura: aFacturaPorCobrar(await repositorio.buscarFacturaPorCobrar(factura.id, tx)),
          },
          creado: true,
        };
      });
    } catch (error) {
      if (!violaRestriccionUnica(restriccionUnica(error), 'pagos', 'clave_idempotencia')) {
        throw error;
      }
      const existente = await repositorio.buscarPagoPorClave(solicitud.claveIdempotencia);
      if (!existente) {
        throw error;
      }
      return resolverReintento(existente, numero, solicitud, usuarioId, undefined, repositorio);
    }
  }

  async obtenerCobroFactura(
    numero: number,
    usuarioId: number,
    cualquierFactura: boolean,
  ): Promise<CobroFactura> {
    const fila =
      numero >= 1 && numero <= MAXIMO_NUMERO
        ? await this.repositorio.buscarCobroFactura(numero, cualquierFactura ? null : usuarioId)
        : null;
    if (!fila) {
      throw new NotFoundException(
        cualquierFactura ? MENSAJE_FACTURA_NO_VIGENTE : MENSAJE_FACTURA_NO_COBRABLE,
      );
    }
    return aCobroFactura(fila, new Date());
  }

  confirmarTransferencia(
    pagoId: number,
    usuarioId: number,
  ): Promise<RespuestaConfirmarTransferencia> {
    if (pagoId < 1 || pagoId > MAXIMO_NUMERO) {
      return Promise.reject(new NotFoundException(MENSAJE_PAGO_INEXISTENTE));
    }
    const repositorio = this.repositorio;
    return repositorio.enTransaccion(async function (tx) {
      const facturaId = await repositorio.buscarFacturaDePago(tx, pagoId);
      if (facturaId === null) {
        throw new NotFoundException(MENSAJE_PAGO_INEXISTENTE);
      }
      const factura = await repositorio.bloquearFactura(tx, facturaId);
      const pago = await repositorio.bloquearPago(tx, pagoId);
      if (pago.medio !== 'transferencia') {
        throw new ConflictException(MENSAJE_SOLO_TRANSFERENCIAS);
      }
      if (pago.confirmado) {
        return respuestaConfirmacion(
          pago.id,
          pago.monto,
          factura.numero,
          factura.saldo,
          factura.estado,
        );
      }
      if (factura.estado === 'anulada') {
        throw new ConflictException(MENSAJE_FACTURA_ANULADA);
      }
      if (factura.estado === 'pagada' || factura.saldo.isZero()) {
        throw new ConflictException(MENSAJE_FACTURA_PAGADA);
      }
      if (pago.monto.greaterThan(factura.saldo)) {
        throw new ConflictException(mensajeSaldoInsuficiente(factura.saldo, pago.monto));
      }
      const saldo = factura.saldo.minus(pago.monto);
      const estado = saldo.isZero() ? 'pagada' : factura.estado;
      await repositorio.confirmarPago(tx, pago.id, usuarioId);
      await repositorio.actualizarSaldo(tx, factura.id, saldo, estado);
      return respuestaConfirmacion(pago.id, pago.monto, factura.numero, saldo, estado);
    });
  }

  rechazarCuadre(): Promise<never> {
    return Promise.reject(new GoneException(MENSAJE_CUADRES_RETIRADOS));
  }
}
