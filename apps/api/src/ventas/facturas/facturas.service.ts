import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  BusquedaClientesFacturas,
  ClienteFiltroFacturas,
  DetalleFacturaInterna,
  ErrorPedidoFacturado,
  FacturaEmpleado,
  FiltroFacturas,
  PaginaFacturas,
  SolicitudFacturarPedido,
} from '@almacenity/tipos';
import { fechaEnZona, finDelDia, inicioDelDia, sumarDias } from '../../comun/fechas/zona-horaria';
import { calcularCuotas, type PlanCuotas } from './cuotas';
import { rangoFechas } from '../../inventario/movimientos/historial';
import {
  aClienteResumen,
  MENSAJE_CLIENTE_INEXISTENTE,
  ORDEN_NATURAL,
} from '../clientes/clientes.service';
import {
  aDetallePedidoEmpleado,
  MENSAJE_PEDIDO_INEXISTENTE,
  mismaVersion,
  VersionCambiadaException,
} from '../ventas.service';
import { AvisosPedidosService } from '../avisos/avisos-pedidos.service';
import { VentasRepository, type PedidoGestion } from '../ventas.repository';
import { FacturasRepository, type FacturaConPedido } from './facturas.repository';
import {
  aDetalleFacturaInterna,
  aFacturaPedidoCliente,
  aPlanCuotas,
  aResumenFacturaListado,
} from './facturas.mapeo';

export const POR_PAGINA_FACTURAS = 20;
export const MAXIMO_CLIENTES_FILTRO = 10;
export const MENSAJE_FACTURA_INEXISTENTE = 'La factura no existe';
export const MENSAJE_PEDIDO_FACTURADO = 'Este pedido ya fue facturado';
export const MENSAJE_PEDIDO_CANCELADO_NO_FACTURABLE =
  'Este pedido fue cancelado y no se puede facturar';
export const MENSAJE_PEDIDO_NO_FACTURABLE = 'Solo se pueden facturar pedidos pendientes';
export const MENSAJE_PLAZO_OBLIGATORIO =
  'El plazo en días es obligatorio cuando la factura es financiada';
export const MENSAJE_PLAZO_PROHIBIDO = 'Una factura de contado no lleva plazo';
export const MENSAJE_PLAN_SOLO_FINANCIADO =
  'Solo una factura financiada puede tener plan de cuotas';
export const MENSAJE_PLAN_INICIO_ANTERIOR =
  'La fecha de inicio de las cuotas no puede ser anterior al día de emisión de la factura';
export const MENSAJE_PLAN_CON_PLAZO =
  'Una factura con plan de cuotas no lleva plazo en días: el vencimiento es el de la última cuota';

export interface ResultadoFacturacion {
  factura: FacturaEmpleado;
  creada: boolean;
}

export class PedidoFacturadoException extends ConflictException {
  constructor(readonly factura: FacturaEmpleado) {
    const cuerpo: ErrorPedidoFacturado = {
      statusCode: 409,
      message: MENSAJE_PEDIDO_FACTURADO,
      error: 'Conflict',
      factura,
    };
    super(cuerpo);
  }
}

function tienePlan(solicitud: SolicitudFacturarPedido): boolean {
  return solicitud.planCuotas !== undefined && solicitud.planCuotas !== null;
}

export function validarPlanCuotas(solicitud: SolicitudFacturarPedido): PlanCuotas | null {
  if (!solicitud.planCuotas) {
    return null;
  }
  if (solicitud.formaPago !== 'financiado') {
    throw new BadRequestException(MENSAJE_PLAN_SOLO_FINANCIADO);
  }
  if (solicitud.plazoDias !== undefined && solicitud.plazoDias !== null) {
    throw new BadRequestException(MENSAJE_PLAN_CON_PLAZO);
  }
  return {
    periodicidad: solicitud.planCuotas.periodicidad,
    numeroCuotas: solicitud.planCuotas.numeroCuotas,
    fechaInicio: solicitud.planCuotas.fechaInicio,
  };
}

function mismasCondiciones(
  factura: FacturaEmpleado,
  solicitud: SolicitudFacturarPedido,
  plan: PlanCuotas | null,
  plazoDias: number | null,
): boolean {
  if (factura.formaPago !== solicitud.formaPago) {
    return false;
  }
  if (plan === null) {
    return factura.planCuotas === null && factura.plazoDias === plazoDias;
  }
  return (
    factura.planCuotas !== null &&
    factura.planCuotas.periodicidad === plan.periodicidad &&
    factura.planCuotas.numeroCuotas === plan.numeroCuotas &&
    factura.planCuotas.fechaInicio === plan.fechaInicio
  );
}

export function validarPlazo(solicitud: SolicitudFacturarPedido): number | null {
  if (solicitud.formaPago === 'financiado') {
    if (tienePlan(solicitud)) {
      return null;
    }
    if (solicitud.plazoDias === undefined || solicitud.plazoDias === null) {
      throw new BadRequestException(MENSAJE_PLAZO_OBLIGATORIO);
    }
    return solicitud.plazoDias;
  }
  if (solicitud.plazoDias !== undefined && solicitud.plazoDias !== null) {
    throw new BadRequestException(MENSAJE_PLAZO_PROHIBIDO);
  }
  return null;
}

export function calcularVencimiento(ahora: Date, plazoDias: number): Date {
  return finDelDia(sumarDias(fechaEnZona(ahora), plazoDias));
}

export function aFacturaEmpleado(factura: FacturaConPedido): FacturaEmpleado {
  return {
    ...aFacturaPedidoCliente(factura),
    pedido: {
      numero: factura.pedido.numero,
      version: factura.pedido.actualizadoEn.toISOString(),
      estado: factura.pedido.estado,
    },
    cliente: aClienteResumen(factura.pedido.cliente),
    planCuotas: aPlanCuotas(factura),
  };
}

@Injectable()
export class FacturasService {
  constructor(
    private readonly repositorio: FacturasRepository,
    private readonly pedidos: VentasRepository,
    private readonly avisos: AvisosPedidosService,
  ) {}

  async obtenerDetalle(numero: number): Promise<DetalleFacturaInterna> {
    const factura = await this.repositorio.buscarDetalle(numero);
    if (!factura) {
      throw new NotFoundException(MENSAJE_FACTURA_INEXISTENTE);
    }
    return aDetalleFacturaInterna(factura, new Date());
  }

  async obtenerCliente(id: number): Promise<ClienteFiltroFacturas> {
    const cliente = await this.repositorio.buscarClientePorId(id);
    if (!cliente) {
      throw new NotFoundException(MENSAJE_CLIENTE_INEXISTENTE);
    }
    return cliente;
  }

  async buscarClientes(filtro: BusquedaClientesFacturas): Promise<ClienteFiltroFacturas[]> {
    const filas = await this.repositorio.buscarClientesPorNombre(filtro.busqueda?.trim() || null);
    return [...filas]
      .sort(function (a, b) {
        return ORDEN_NATURAL.compare(a.nombre, b.nombre) || a.id - b.id;
      })
      .slice(0, MAXIMO_CLIENTES_FILTRO);
  }

  async listar(filtro: FiltroFacturas): Promise<PaginaFacturas> {
    const fecha = rangoFechas(filtro.desde, filtro.hasta);
    const pagina = filtro.pagina ?? 1;
    const porPagina = filtro.porPagina ?? POR_PAGINA_FACTURAS;
    const [facturas, total] = await this.repositorio.listar({
      estado: filtro.estado,
      clienteId: filtro.clienteId,
      fecha,
      saltar: (pagina - 1) * porPagina,
      tomar: porPagina,
    });
    return {
      facturas: facturas.map(aResumenFacturaListado),
      total,
      pagina,
      porPagina,
      totalPaginas: Math.ceil(total / porPagina),
    };
  }

  async facturarPedido(
    numero: number,
    solicitud: SolicitudFacturarPedido,
  ): Promise<ResultadoFacturacion> {
    const plan = validarPlanCuotas(solicitud);
    const plazoDias = validarPlazo(solicitud);
    const repositorio = this.repositorio;
    const pedidos = this.pedidos;
    let creadoPorId = 0;
    const resultado = await pedidos.enTransaccion(async function (tx) {
      const bloqueado = await pedidos.bloquearPedido(tx, numero);
      if (!bloqueado) {
        throw new NotFoundException(MENSAJE_PEDIDO_INEXISTENTE);
      }
      creadoPorId = bloqueado.creadoPorId;
      const existente = await repositorio.buscarPorPedido(tx, bloqueado.id);
      if (existente && existente.estado !== 'anulada') {
        const factura = aFacturaEmpleado(existente);
        if (mismasCondiciones(factura, solicitud, plan, plazoDias)) {
          return { factura, creada: false };
        }
        throw new PedidoFacturadoException(factura);
      }
      if (bloqueado.estado === 'cancelado') {
        throw new ConflictException(MENSAJE_PEDIDO_CANCELADO_NO_FACTURABLE);
      }
      if (bloqueado.estado !== 'pendiente') {
        throw new ConflictException(MENSAJE_PEDIDO_NO_FACTURABLE);
      }
      const actual = (await pedidos.buscarPedidoGestion({ id: bloqueado.id }, tx)) as PedidoGestion;
      if (!mismaVersion(actual.actualizadoEn, solicitud.versionEsperada)) {
        throw new VersionCambiadaException(aDetallePedidoEmpleado(actual));
      }
      const instante = new Date();
      if (plan !== null && plan.fechaInicio < fechaEnZona(instante)) {
        throw new BadRequestException(MENSAJE_PLAN_INICIO_ANTERIOR);
      }
      const cuotas = plan === null ? null : calcularCuotas(plan, actual.total);
      let fechaVencimiento: Date | null = null;
      if (cuotas !== null) {
        fechaVencimiento = cuotas[cuotas.length - 1].vencimiento;
      } else if (plazoDias !== null) {
        fechaVencimiento = calcularVencimiento(instante, plazoDias);
      }
      const numeroFactura = await repositorio.siguienteNumero(tx, bloqueado.empresaId);
      const creada = await repositorio.crear(tx, {
        empresaId: bloqueado.empresaId,
        numero: numeroFactura,
        pedidoId: bloqueado.id,
        fecha: instante,
        formaPago: solicitud.formaPago,
        fechaVencimiento,
        periodicidadCuotas: plan === null ? null : plan.periodicidad,
        numeroCuotas: plan === null ? null : plan.numeroCuotas,
        fechaInicioCuotas: plan === null ? null : inicioDelDia(plan.fechaInicio),
        total: actual.total,
        cuotas: (cuotas ?? []).map(function (cuota) {
          return {
            numero: cuota.numero,
            fecha: inicioDelDia(cuota.fecha),
            vencimiento: cuota.vencimiento,
            monto: cuota.monto,
          };
        }),
      });
      return { factura: aFacturaEmpleado(creada), creada: true };
    });
    if (resultado.creada) {
      this.avisos.pedidoListoParaEmpacar({ numero, creadoPorId });
    }
    return resultado;
  }
}
