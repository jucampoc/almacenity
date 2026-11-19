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
import { fechaEnZona, finDelDia, sumarDias } from '../../comun/fechas/zona-horaria';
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

export function validarPlazo(solicitud: SolicitudFacturarPedido): number | null {
  if (solicitud.formaPago === 'financiado') {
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
    return aDetalleFacturaInterna(factura);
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
        if (factura.formaPago === solicitud.formaPago && factura.plazoDias === plazoDias) {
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
      const numeroFactura = await repositorio.siguienteNumero(tx);
      const creada = await repositorio.crear(tx, {
        numero: numeroFactura,
        pedidoId: bloqueado.id,
        fecha: instante,
        formaPago: solicitud.formaPago,
        fechaVencimiento: plazoDias === null ? null : calcularVencimiento(instante, plazoDias),
        total: actual.total,
      });
      return { factura: aFacturaEmpleado(creada), creada: true };
    });
    if (resultado.creada) {
      this.avisos.pedidoListoParaEmpacar({ numero, creadoPorId });
    }
    return resultado;
  }
}
