import type { QueryClient } from '@tanstack/react-query';
import type {
  BusquedaClientesFacturas,
  BusquedaClientesPedidos,
  ClienteFiltroFacturas,
  ClienteFiltroPedidos,
  ClienteResumen,
  DetallePedidoCliente,
  DetalleDevolucion,
  DetalleFacturaInterna,
  DetallePedidoEmpleado,
  FacturaEmpleado,
  FiltroClientes,
  FiltroDevoluciones,
  FiltroFacturas,
  FiltroMisPedidos,
  FiltroPedidosEmpleado,
  FiltroPedidosParaDevolucion,
  FiltroPedidosPorEmpacar,
  LineaPrecioCambiado,
  LineaSinStock,
  PaginaClientes,
  PaginaDevoluciones,
  PaginaFacturas,
  PaginaMisPedidos,
  PaginaPedidosEmpleado,
  PaginaPedidosParaDevolucion,
  PaginaPedidosPorEmpacar,
  PedidoCliente,
  PedidoConCliente,
  PedidoEmpacado,
  PedidoPorEmpacar,
  PedidoAsignacion,
  PedidoEntrega,
  PedidoParaDevolucion,
  ResumenPedidosPendientes,
  SolicitudActualizarCliente,
  SolicitudCrearCliente,
  SolicitudCrearPedidoCliente,
  SolicitudCrearPedidoPorCliente,
  SolicitudAsignarEntrega,
  SolicitudCancelarPedido,
  SolicitudEditarPedido,
  SolicitudFacturarPedido,
  SolicitudRegistrarDevolucion,
  SolicitudResolverDevolucion,
  TableroDespacho,
  TableroEntregas,
} from '@almacenity/tipos';
import { ErrorApi, lineasDeError, solicitar } from './cliente';

const RUTA_PEDIDOS = '/ventas/pedidos';
const RUTA_MIS_PEDIDOS = '/ventas/mis-pedidos';
const RUTA_CLIENTES = '/ventas/clientes';
const RUTA_PEDIDO_POR_CLIENTE = '/ventas/pedidos/por-cliente';
const RUTA_PEDIDOS_EMPLEADO = '/ventas/pedidos';
const RUTA_FACTURAS = '/ventas/facturas';
const RUTA_EMPAQUE = '/ventas/empaque/pedidos';
const RUTA_DEVOLUCIONES = '/ventas/devoluciones';
const RUTA_ENTREGAS = '/ventas/entregas';
const PARTE_DETALLE = 'detalle';

export const clavesVentas = {
  todas: ['ventas'] as const,
  misPedidos: ['ventas', 'mis-pedidos'] as const,
  listaMisPedidos: function (filtro: FiltroMisPedidos) {
    return ['ventas', 'mis-pedidos', 'lista', filtro] as const;
  },
  miPedido: function (numero: number) {
    return ['ventas', 'mis-pedidos', 'detalle', numero] as const;
  },
  pedido: function (numero: number) {
    return ['ventas', 'pedidos', 'detalle', numero] as const;
  },
  resumenPedidos: ['ventas', 'pedidos', 'resumen'] as const,
  listaPedidosEmpleado: function (filtro: FiltroPedidosEmpleado) {
    return ['ventas', 'pedidos', 'lista', filtro] as const;
  },
  clientesPedidos: function (filtro: BusquedaClientesPedidos) {
    return ['ventas', 'pedidos', 'clientes', filtro] as const;
  },
  clientePedido: function (id: number) {
    return ['ventas', 'pedidos', 'cliente', id] as const;
  },
  porEmpacar: ['ventas', 'empaque', 'pedidos'] as const,
  colasEmpaque: ['ventas', 'empaque', 'pedidos', 'pagina'] as const,
  colaEmpaque: function (pagina: number) {
    return ['ventas', 'empaque', 'pedidos', 'pagina', pagina] as const;
  },
  pedidoPorEmpacar: function (numero: number) {
    return ['ventas', 'empaque', 'pedidos', 'detalle', numero] as const;
  },
  facturas: ['ventas', 'facturas'] as const,
  listaFacturas: function (filtro: FiltroFacturas) {
    return ['ventas', 'facturas', 'lista', filtro] as const;
  },
  clientesFacturas: function (filtro: BusquedaClientesFacturas) {
    return ['ventas', 'facturas', 'clientes', filtro] as const;
  },
  clienteFactura: function (id: number) {
    return ['ventas', 'facturas', 'cliente', id] as const;
  },
  factura: function (numero: number) {
    return ['ventas', 'facturas', 'detalle', numero] as const;
  },
  entregas: ['ventas', 'entregas'] as const,
  tableroEntregas: ['ventas', 'entregas', 'tablero'] as const,
  despachoEntregas: ['ventas', 'entregas', 'despacho'] as const,
  devoluciones: ['ventas', 'devoluciones'] as const,
  listaDevoluciones: function (filtro: FiltroDevoluciones) {
    return ['ventas', 'devoluciones', 'lista', filtro] as const;
  },
  devolucion: function (id: number) {
    return ['ventas', 'devoluciones', 'detalle', id] as const;
  },
  pedidoParaDevolucion: function (numero: number) {
    return ['ventas', 'devoluciones', 'pedido', numero] as const;
  },
  pedidosParaDevolucion: function (filtro: FiltroPedidosParaDevolucion) {
    return ['ventas', 'devoluciones', 'pedidos', filtro] as const;
  },
  clientes: ['ventas', 'clientes'] as const,
  listaClientes: function (filtro: FiltroClientes) {
    return ['ventas', 'clientes', 'lista', filtro] as const;
  },
  listaClientesInactivos: function (filtro: FiltroClientes) {
    return ['ventas', 'clientes', 'inactivos', filtro] as const;
  },
  cliente: function (id: number) {
    return ['ventas', 'clientes', 'detalle', id] as const;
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

function esClienteResumen(valor: unknown): valor is ClienteResumen {
  return (
    esObjeto(valor) &&
    typeof valor.id === 'number' &&
    typeof valor.nombre === 'string' &&
    (typeof valor.telefono === 'string' || valor.telefono === null) &&
    typeof valor.direccion === 'string' &&
    typeof valor.tieneCuenta === 'boolean'
  );
}

export function clienteRepetido(error: unknown): ClienteResumen | null {
  if (!(error instanceof ErrorApi) || error.estado !== ESTADO_CONFLICTO || !esObjeto(error.datos)) {
    return null;
  }
  const cliente = error.datos.cliente;
  return esClienteResumen(cliente) ? cliente : null;
}

export function pedidoActualDeConflicto<P extends { version: string }>(error: unknown): P | null {
  if (!(error instanceof ErrorApi) || error.estado !== ESTADO_CONFLICTO || !esObjeto(error.datos)) {
    return null;
  }
  const pedido = error.datos.pedido;
  if (
    !esObjeto(pedido) ||
    typeof pedido.numero !== 'number' ||
    typeof pedido.version !== 'string' ||
    typeof pedido.estado !== 'string' ||
    !Array.isArray(pedido.lineas)
  ) {
    return null;
  }
  return pedido as unknown as P;
}

export function invalidarListasVentas(clienteConsultas: QueryClient): Promise<void> {
  return clienteConsultas.invalidateQueries({
    queryKey: clavesVentas.todas,
    predicate: function (consulta) {
      return consulta.queryKey[2] !== PARTE_DETALLE;
    },
  });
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

function consultaClientes(filtro: FiltroClientes): string {
  const parametros = new URLSearchParams();
  if (filtro.busqueda) {
    parametros.set('busqueda', filtro.busqueda);
  }
  if (filtro.pagina !== undefined) {
    parametros.set('pagina', String(filtro.pagina));
  }
  if (filtro.porPagina !== undefined) {
    parametros.set('porPagina', String(filtro.porPagina));
  }
  const texto = parametros.toString();
  return texto ? `?${texto}` : '';
}

export function listarClientes(filtro: FiltroClientes): Promise<PaginaClientes> {
  return solicitar<PaginaClientes>(`${RUTA_CLIENTES}${consultaClientes(filtro)}`);
}

export function listarClientesInactivos(filtro: FiltroClientes): Promise<PaginaClientes> {
  return solicitar<PaginaClientes>(`${RUTA_CLIENTES}/inactivos${consultaClientes(filtro)}`);
}

export function desactivarCliente(id: number): Promise<void> {
  return solicitar<void>(`${RUTA_CLIENTES}/${id}/desactivar`, { metodo: 'POST' });
}

export function reactivarCliente(id: number): Promise<void> {
  return solicitar<void>(`${RUTA_CLIENTES}/${id}/reactivar`, { metodo: 'POST' });
}

export function crearCliente(solicitud: SolicitudCrearCliente): Promise<ClienteResumen> {
  return solicitar<ClienteResumen>(RUTA_CLIENTES, { metodo: 'POST', cuerpo: solicitud });
}

export function obtenerCliente(id: number): Promise<ClienteResumen> {
  return solicitar<ClienteResumen>(`${RUTA_CLIENTES}/${id}`);
}

export function actualizarCliente(
  id: number,
  solicitud: SolicitudActualizarCliente,
): Promise<ClienteResumen> {
  return solicitar<ClienteResumen>(`${RUTA_CLIENTES}/${id}`, {
    metodo: 'PATCH',
    cuerpo: solicitud,
  });
}

export function crearPedidoPorCliente(
  solicitud: SolicitudCrearPedidoPorCliente,
): Promise<PedidoConCliente> {
  return solicitar<PedidoConCliente>(RUTA_PEDIDO_POR_CLIENTE, {
    metodo: 'POST',
    cuerpo: solicitud,
  });
}

export function editarMiPedido(
  numero: number,
  solicitud: SolicitudEditarPedido,
): Promise<DetallePedidoCliente> {
  return solicitar<DetallePedidoCliente>(`${RUTA_MIS_PEDIDOS}/${numero}`, {
    metodo: 'PUT',
    cuerpo: solicitud,
  });
}

export function cancelarMiPedido(
  numero: number,
  solicitud: SolicitudCancelarPedido,
): Promise<DetallePedidoCliente> {
  return solicitar<DetallePedidoCliente>(`${RUTA_MIS_PEDIDOS}/${numero}/cancelar`, {
    metodo: 'POST',
    cuerpo: solicitud,
  });
}

export function obtenerResumenPedidos(): Promise<ResumenPedidosPendientes> {
  return solicitar<ResumenPedidosPendientes>(`${RUTA_PEDIDOS_EMPLEADO}/resumen`);
}

export function listarPedidosEmpleado(
  filtro: FiltroPedidosEmpleado,
): Promise<PaginaPedidosEmpleado> {
  const parametros = new URLSearchParams();
  if (filtro.estado) {
    parametros.set('estado', filtro.estado);
  }
  if (filtro.clienteId !== undefined) {
    parametros.set('clienteId', String(filtro.clienteId));
  }
  if (filtro.desde) {
    parametros.set('desde', filtro.desde);
  }
  if (filtro.hasta) {
    parametros.set('hasta', filtro.hasta);
  }
  if (filtro.pagina !== undefined) {
    parametros.set('pagina', String(filtro.pagina));
  }
  if (filtro.porPagina !== undefined) {
    parametros.set('porPagina', String(filtro.porPagina));
  }
  const texto = parametros.toString();
  return solicitar<PaginaPedidosEmpleado>(`${RUTA_PEDIDOS_EMPLEADO}${texto ? `?${texto}` : ''}`);
}

export function buscarClientesPedidos(
  filtro: BusquedaClientesPedidos,
): Promise<ClienteFiltroPedidos[]> {
  const parametros = new URLSearchParams();
  if (filtro.busqueda) {
    parametros.set('busqueda', filtro.busqueda);
  }
  const texto = parametros.toString();
  return solicitar<ClienteFiltroPedidos[]>(
    `${RUTA_PEDIDOS_EMPLEADO}/clientes${texto ? `?${texto}` : ''}`,
  );
}

export function obtenerClientePedido(id: number): Promise<ClienteFiltroPedidos> {
  return solicitar<ClienteFiltroPedidos>(`${RUTA_PEDIDOS_EMPLEADO}/clientes/${id}`);
}

export function obtenerPedido(numero: number): Promise<DetallePedidoEmpleado> {
  return solicitar<DetallePedidoEmpleado>(`${RUTA_PEDIDOS_EMPLEADO}/${numero}`);
}

export function facturarPedido(
  numero: number,
  solicitud: SolicitudFacturarPedido,
): Promise<FacturaEmpleado> {
  return solicitar<FacturaEmpleado>(`${RUTA_PEDIDOS_EMPLEADO}/${numero}/facturar`, {
    metodo: 'POST',
    cuerpo: solicitud,
  });
}

export function editarPedido(
  numero: number,
  solicitud: SolicitudEditarPedido,
): Promise<DetallePedidoEmpleado> {
  return solicitar<DetallePedidoEmpleado>(`${RUTA_PEDIDOS_EMPLEADO}/${numero}`, {
    metodo: 'PUT',
    cuerpo: solicitud,
  });
}

export function cancelarPedido(
  numero: number,
  solicitud: SolicitudCancelarPedido,
): Promise<DetallePedidoEmpleado> {
  return solicitar<DetallePedidoEmpleado>(`${RUTA_PEDIDOS_EMPLEADO}/${numero}/cancelar`, {
    metodo: 'POST',
    cuerpo: solicitud,
  });
}

export function listarPedidosPorEmpacar(
  filtro: FiltroPedidosPorEmpacar,
): Promise<PaginaPedidosPorEmpacar> {
  const parametros = new URLSearchParams();
  if (filtro.pagina !== undefined) {
    parametros.set('pagina', String(filtro.pagina));
  }
  if (filtro.porPagina !== undefined) {
    parametros.set('porPagina', String(filtro.porPagina));
  }
  const texto = parametros.toString();
  return solicitar<PaginaPedidosPorEmpacar>(`${RUTA_EMPAQUE}${texto ? `?${texto}` : ''}`);
}

export function obtenerPedidoPorEmpacar(numero: number): Promise<PedidoPorEmpacar> {
  return solicitar<PedidoPorEmpacar>(`${RUTA_EMPAQUE}/${numero}`);
}

export function empacarPedido(numero: number): Promise<PedidoEmpacado> {
  return solicitar<PedidoEmpacado>(`${RUTA_EMPAQUE}/${numero}/empacar`, { metodo: 'POST' });
}

export function marcarLineaEmpaque(
  numero: number,
  varianteId: number,
  empacada: boolean,
): Promise<PedidoPorEmpacar> {
  return solicitar<PedidoPorEmpacar>(`${RUTA_EMPAQUE}/${numero}/lineas/${varianteId}`, {
    metodo: 'PUT',
    cuerpo: { empacada },
  });
}

export function obtenerTableroEntregas(): Promise<TableroEntregas> {
  return solicitar<TableroEntregas>(RUTA_ENTREGAS);
}

export function obtenerDespachoEntregas(): Promise<TableroDespacho> {
  return solicitar<TableroDespacho>(`${RUTA_ENTREGAS}/despacho`);
}

export function asignarEntrega(
  numero: number,
  repartidorId: number | null,
): Promise<PedidoAsignacion> {
  const cuerpo: SolicitudAsignarEntrega = { repartidorId };
  return solicitar<PedidoAsignacion>(`${RUTA_ENTREGAS}/${numero}/asignacion`, {
    metodo: 'PATCH',
    cuerpo,
  });
}

function accionEntrega(numero: number, accion: string): Promise<PedidoEntrega> {
  return solicitar<PedidoEntrega>(`${RUTA_ENTREGAS}/${numero}/${accion}`, { metodo: 'POST' });
}

export function iniciarEntrega(numero: number): Promise<PedidoEntrega> {
  return accionEntrega(numero, 'iniciar');
}

export function entregarPedido(numero: number): Promise<PedidoEntrega> {
  return accionEntrega(numero, 'entregar');
}

export function listarDevoluciones(filtro: FiltroDevoluciones): Promise<PaginaDevoluciones> {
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
  return solicitar<PaginaDevoluciones>(`${RUTA_DEVOLUCIONES}${texto ? `?${texto}` : ''}`);
}

export function buscarPedidosParaDevolucion(
  filtro: FiltroPedidosParaDevolucion,
): Promise<PaginaPedidosParaDevolucion> {
  const parametros = new URLSearchParams();
  if (filtro.busqueda) {
    parametros.set('busqueda', filtro.busqueda);
  }
  if (filtro.pagina !== undefined) {
    parametros.set('pagina', String(filtro.pagina));
  }
  if (filtro.porPagina !== undefined) {
    parametros.set('porPagina', String(filtro.porPagina));
  }
  const texto = parametros.toString();
  return solicitar<PaginaPedidosParaDevolucion>(
    `${RUTA_DEVOLUCIONES}/pedidos${texto ? `?${texto}` : ''}`,
  );
}

export function obtenerPedidoParaDevolucion(numero: number): Promise<PedidoParaDevolucion> {
  return solicitar<PedidoParaDevolucion>(`${RUTA_DEVOLUCIONES}/pedidos/${numero}`);
}

export function obtenerDevolucion(id: number): Promise<DetalleDevolucion> {
  return solicitar<DetalleDevolucion>(`${RUTA_DEVOLUCIONES}/${id}`);
}

export function registrarDevolucion(
  numeroPedido: number,
  solicitud: SolicitudRegistrarDevolucion,
): Promise<DetalleDevolucion> {
  return solicitar<DetalleDevolucion>(`${RUTA_PEDIDOS_EMPLEADO}/${numeroPedido}/devoluciones`, {
    metodo: 'POST',
    cuerpo: solicitud,
  });
}

export function subirFotoDevolucion(id: number, archivo: Blob): Promise<DetalleDevolucion> {
  const formulario = new FormData();
  formulario.append('foto', archivo);
  return solicitar<DetalleDevolucion>(`${RUTA_DEVOLUCIONES}/${id}/fotos`, {
    metodo: 'POST',
    cuerpo: formulario,
  });
}

export function eliminarFotoDevolucion(id: number, fotoId: number): Promise<DetalleDevolucion> {
  return solicitar<DetalleDevolucion>(`${RUTA_DEVOLUCIONES}/${id}/fotos/${fotoId}`, {
    metodo: 'DELETE',
  });
}

export function resolverDevolucion(
  id: number,
  solicitud: SolicitudResolverDevolucion,
): Promise<DetalleDevolucion> {
  return solicitar<DetalleDevolucion>(`${RUTA_DEVOLUCIONES}/${id}/resolver`, {
    metodo: 'POST',
    cuerpo: solicitud,
  });
}

export function listarFacturas(filtro: FiltroFacturas): Promise<PaginaFacturas> {
  const parametros = new URLSearchParams();
  if (filtro.estado) {
    parametros.set('estado', filtro.estado);
  }
  if (filtro.clienteId !== undefined) {
    parametros.set('clienteId', String(filtro.clienteId));
  }
  if (filtro.desde) {
    parametros.set('desde', filtro.desde);
  }
  if (filtro.hasta) {
    parametros.set('hasta', filtro.hasta);
  }
  if (filtro.pagina !== undefined) {
    parametros.set('pagina', String(filtro.pagina));
  }
  if (filtro.porPagina !== undefined) {
    parametros.set('porPagina', String(filtro.porPagina));
  }
  const texto = parametros.toString();
  return solicitar<PaginaFacturas>(`${RUTA_FACTURAS}${texto ? `?${texto}` : ''}`);
}

export function buscarClientesFacturas(
  filtro: BusquedaClientesFacturas,
): Promise<ClienteFiltroFacturas[]> {
  const parametros = new URLSearchParams();
  if (filtro.busqueda) {
    parametros.set('busqueda', filtro.busqueda);
  }
  const texto = parametros.toString();
  return solicitar<ClienteFiltroFacturas[]>(`${RUTA_FACTURAS}/clientes${texto ? `?${texto}` : ''}`);
}

export function obtenerClienteFactura(id: number): Promise<ClienteFiltroFacturas> {
  return solicitar<ClienteFiltroFacturas>(`${RUTA_FACTURAS}/clientes/${id}`);
}

export function obtenerFactura(numero: number): Promise<DetalleFacturaInterna> {
  return solicitar<DetalleFacturaInterna>(`${RUTA_FACTURAS}/${numero}`);
}
