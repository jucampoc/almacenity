import type {
  DetallePedidoCliente,
  FiltroMisPedidos,
  LineaPrecioCambiado,
  LineaSinStock,
  PaginaMisPedidos,
  PedidoCliente,
  SolicitudCrearPedidoCliente,
} from '@almacenity/tipos';
import { lineasDeError, solicitar } from './cliente';

const RUTA_PEDIDOS = '/ventas/pedidos';
const RUTA_MIS_PEDIDOS = '/ventas/mis-pedidos';

export const clavesVentas = {
  todas: ['ventas'] as const,
  misPedidos: ['ventas', 'mis-pedidos'] as const,
  listaMisPedidos: function (filtro: FiltroMisPedidos) {
    return ['ventas', 'mis-pedidos', 'lista', filtro] as const;
  },
  miPedido: function (numero: number) {
    return ['ventas', 'mis-pedidos', 'detalle', numero] as const;
  },
};
const ESTADO_CONFLICTO = 409;
const MOTIVOS_SIN_STOCK = ['stock', 'no_disponible'];

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return valor !== null && typeof valor === 'object';
}

function esLineaSinStock(valor: unknown): valor is LineaSinStock {
  return (
    esObjeto(valor) &&
    typeof valor.varianteId === 'number' &&
    typeof valor.nombre === 'string' &&
    typeof valor.solicitado === 'number' &&
    typeof valor.disponible === 'number' &&
    typeof valor.motivo === 'string' &&
    MOTIVOS_SIN_STOCK.includes(valor.motivo)
  );
}

function esLineaPrecioCambiado(valor: unknown): valor is LineaPrecioCambiado {
  return (
    esObjeto(valor) &&
    typeof valor.varianteId === 'number' &&
    typeof valor.nombre === 'string' &&
    typeof valor.precioEsperado === 'number' &&
    (typeof valor.precioActual === 'number' || valor.precioActual === null)
  );
}

export function lineasSinStock(error: unknown): LineaSinStock[] {
  return lineasDeError(error, ESTADO_CONFLICTO, esLineaSinStock);
}

export function lineasPrecioCambiado(error: unknown): LineaPrecioCambiado[] {
  return lineasDeError(error, ESTADO_CONFLICTO, esLineaPrecioCambiado);
}

export function crearPedidoCliente(solicitud: SolicitudCrearPedidoCliente): Promise<PedidoCliente> {
  return solicitar<PedidoCliente>(RUTA_PEDIDOS, { metodo: 'POST', cuerpo: solicitud });
}

export function listarMisPedidos(filtro: FiltroMisPedidos): Promise<PaginaMisPedidos> {
  const parametros = new URLSearchParams();
  if (filtro.estado) {
    parametros.set('estado', filtro.estado);
  }
  if (filtro.pagina !== undefined) {
    parametros.set('pagina', String(filtro.pagina));
  }
  if (filtro.porPagina !== undefined) {
    parametros.set('porPagina', String(filtro.porPagina));
  }
  const texto = parametros.toString();
  return solicitar<PaginaMisPedidos>(`${RUTA_MIS_PEDIDOS}${texto ? `?${texto}` : ''}`);
}

export function obtenerMiPedido(numero: number): Promise<DetallePedidoCliente> {
  return solicitar<DetallePedidoCliente>(`${RUTA_MIS_PEDIDOS}/${numero}`);
}
