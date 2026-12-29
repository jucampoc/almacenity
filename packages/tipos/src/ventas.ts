import type { PagoDeFactura } from './finanzas.js';
import type { UbicacionResumen } from './inventario.js';
import type { ReferenciaUsuario } from './permisos.js';
export const ESTADOS_PEDIDO = [
  'pendiente',
  'facturado',
  'empacado',
  'en_reparto',
  'entregado',
  'cancelado',
] as const;

export type EstadoPedido = (typeof ESTADOS_PEDIDO)[number];

export interface LineaSolicitudPedido {
  varianteId: number;
  cantidad: number;
  precioEsperado: number;
}

export interface SolicitudPedidoNuevo {
  lineas: LineaSolicitudPedido[];
  nota?: string;
  claveIdempotencia: string;
}

export interface SolicitudCrearPedidoCliente extends SolicitudPedidoNuevo {
  codigoMayorista?: string;
}

export interface LineaPedidoCliente {
  varianteId: number;
  codigo: string;
  nombre: string;
  variante: string | null;
  cantidad: number;
  precioUnitario: number;
  subtotal: number;
}

export interface PedidoCliente {
  id: number;
  numero: number;
  estado: EstadoPedido;
  fecha: string;
  nota: string | null;
  mayorista: boolean;
  total: number;
  lineas: LineaPedidoCliente[];
}

export type MotivoLineaSinStock = 'stock' | 'no_disponible';

export interface LineaSinStock {
  varianteId: number;
  nombre: string;
  solicitado: number;
  disponible: number;
  motivo: MotivoLineaSinStock;
}

export interface LineaPrecioCambiado {
  varianteId: number;
  nombre: string;
  precioEsperado: number;
  precioActual: number | null;
}

export interface ErrorStockInsuficiente {
  statusCode: 409;
  message: string;
  error: string;
  lineas: LineaSinStock[];
}

export interface ErrorPrecioCambiado {
  statusCode: 409;
  message: string;
  error: string;
  lineas: LineaPrecioCambiado[];
}

export const FORMAS_PAGO = ['contado', 'financiado'] as const;

export type FormaPago = (typeof FORMAS_PAGO)[number];

export const PERIODICIDADES_CUOTAS = ['quincenal', 'mensual'] as const;

export type PeriodicidadCuotas = (typeof PERIODICIDADES_CUOTAS)[number];

export const NUMERO_MAXIMO_CUOTAS = 120;

export interface PlanCuotasFactura {
  periodicidad: PeriodicidadCuotas;
  numeroCuotas: number;
  fechaInicio: string;
}

export interface CuotaFactura {
  numero: number;
  fecha: string;
  vencimiento: string;
  monto: number;
}

export interface PlanCuotasConCalendario extends PlanCuotasFactura {
  cuotas: CuotaFactura[];
}

export type EstadoCuotaFactura =
  'pagada' | 'cubierta' | 'en_verificacion' | 'vencida' | 'parcial' | 'pendiente';

export interface CuotaFacturaConEstado extends CuotaFactura {
  pagado: number;
  credito: number;
  enVerificacion: number;
  saldo: number;
  porCobrar: number;
  vencida: boolean;
  estado: EstadoCuotaFactura;
}

export interface PlanCuotasConEstado extends PlanCuotasFactura {
  cuotas: CuotaFacturaConEstado[];
}

export interface CuotaReferenciaCobro extends CuotaFactura {
  saldo: number;
  porCobrar: number;
}

export interface PlanCuotasCobro extends PlanCuotasConEstado {
  referencia: CuotaReferenciaCobro | null;
}

export const ESTADOS_FACTURA = ['pendiente', 'pagada', 'anulada'] as const;

export type EstadoFactura = (typeof ESTADOS_FACTURA)[number];

export const ESTADOS_DEVOLUCION = ['pendiente', 'aprobada', 'rechazada'] as const;

export type EstadoDevolucion = (typeof ESTADOS_DEVOLUCION)[number];

export const RESOLUCIONES_DEVOLUCION = ['aprobada', 'rechazada'] as const;

export type ResolucionEstadoDevolucion = (typeof RESOLUCIONES_DEVOLUCION)[number];

export interface FiltroPedidosParaDevolucion {
  busqueda?: string;
  pagina?: number;
  porPagina?: number;
}

export interface OpcionPedidoDevolucion {
  numero: number;
  fechaEntrega: string | null;
  cliente: Pick<ClienteResumen, 'id' | 'nombre'>;
}

export interface PaginaPedidosParaDevolucion {
  pedidos: OpcionPedidoDevolucion[];
  total: number;
  pagina: number;
  porPagina: number;
  totalPaginas: number;
}

export interface LineaPedidoParaDevolucion {
  pedidoDetalleId: number;
  varianteId: number;
  codigo: string;
  nombre: string;
  variante: string | null;
  codigoVariante: string | null;
  cantidadVendida: number;
  cantidadDisponible: number;
}

export interface PedidoParaDevolucion {
  numero: number;
  fecha: string;
  fechaEntrega: string | null;
  cliente: Pick<ClienteResumen, 'id' | 'nombre'>;
  lineas: LineaPedidoParaDevolucion[];
}

export interface SolicitudRegistrarDevolucion {
  pedidoDetalleId: number;
  cantidad: number;
  motivo: string;
}

export interface SolicitudResolverDevolucion {
  estado: ResolucionEstadoDevolucion;
}

export interface ResumenPedidoCliente {
  numero: number;
  fecha: string;
  estado: EstadoPedido;
  total: number;
  unidades: number;
  lineas: number;
}

export interface FacturaPedidoCliente {
  numero: number;
  fecha: string;
  formaPago: FormaPago;
  plazoDias: number | null;
  fechaVencimiento: string | null;
  total: number;
  saldo: number;
  estado: EstadoFactura;
}

export type AutorCancelacion = 'cliente' | 'bodega';

export interface CancelacionPedidoCliente {
  motivo: string | null;
  fecha: string;
  canceladoPor: AutorCancelacion;
}

export interface DetallePedidoCliente extends PedidoCliente {
  factura: FacturaPedidoCliente | null;
  planCuotas: PlanCuotasConEstado | null;
  fechaEntrega: string | null;
  version: string;
  cancelacion: CancelacionPedidoCliente | null;
}

export interface FiltroMisPedidos {
  estado?: EstadoPedido;
  pagina?: number;
  porPagina?: number;
}

export interface PaginaMisPedidos {
  pedidos: ResumenPedidoCliente[];
  total: number;
  pagina: number;
  porPagina: number;
  totalPaginas: number;
}

export interface FiltroPedidosEmpleado {
  estado?: EstadoPedido;
  clienteId?: number;
  desde?: string;
  hasta?: string;
  pagina?: number;
  porPagina?: number;
}

export interface ResumenPedidoEmpleado extends ResumenPedidoCliente {
  mayorista: boolean;
  cliente: Pick<ClienteResumen, 'id' | 'nombre'>;
}

export type ClienteFiltroPedidos = Pick<ClienteResumen, 'id' | 'nombre'>;

export interface BusquedaClientesPedidos {
  busqueda?: string;
}

export interface PaginaPedidosEmpleado {
  pedidos: ResumenPedidoEmpleado[];
  total: number;
  pagina: number;
  porPagina: number;
  totalPaginas: number;
}

export interface ClienteResumen {
  id: number;
  nombre: string;
  telefono: string | null;
  direccion: string;
  tieneCuenta: boolean;
}

export interface PerfilCliente extends ClienteResumen {
  correoContacto: string | null;
  correoContactoVerificado: boolean;
}

export interface FiltroClientes {
  busqueda?: string;
  pagina?: number;
  porPagina?: number;
}

export interface PaginaClientes {
  clientes: PerfilCliente[];
  total: number;
  pagina: number;
  porPagina: number;
  totalPaginas: number;
}

export interface SolicitudCrearCliente {
  nombre: string;
  telefono: string;
  direccion: string;
  correoContacto?: string | null;
}

export interface SolicitudActualizarCliente {
  nombre?: string;
  telefono?: string;
  direccion?: string;
  correoContacto?: string | null;
}

export interface SolicitudCrearPedidoPorCliente extends SolicitudPedidoNuevo {
  clienteId: number;
}

export interface PedidoConCliente extends PedidoCliente {
  cliente: ClienteResumen;
}

export interface UsuarioReferencia {
  id: number;
  nombre: string;
}

export interface CancelacionPedido {
  motivo: string | null;
  fecha: string;
  canceladoPor: UsuarioReferencia | null;
}

export interface LineaPedidoEmpleado extends LineaPedidoCliente {
  pedidoDetalleId: number;
}

export interface DetallePedidoEmpleado extends Omit<PedidoCliente, 'lineas'> {
  lineas: LineaPedidoEmpleado[];
  version: string;
  cliente: ClienteResumen;
  creadoPor: UsuarioReferencia;
  factura: FacturaPedidoCliente | null;
  fechaEntrega: string | null;
  cancelacion: CancelacionPedido | null;
}

export interface SolicitudEditarPedido {
  lineas: LineaSolicitudPedido[];
  nota?: string;
  versionEsperada: string;
}

export interface SolicitudCancelarPedido {
  motivo?: string;
  versionEsperada: string;
}

export interface ErrorVersionPedido<P> {
  statusCode: 409;
  message: string;
  error: string;
  pedido: P;
}

export const PLAZO_MAXIMO_DIAS = 365;

export interface SolicitudFacturarPedido {
  formaPago: FormaPago;
  plazoDias?: number;
  planCuotas?: PlanCuotasFactura | null;
  versionEsperada: string;
}

export interface FacturaEmpleado extends FacturaPedidoCliente {
  pedido: { numero: number; version: string; estado: EstadoPedido };
  cliente: ClienteResumen;
  planCuotas: PlanCuotasConCalendario | null;
}

export interface ErrorPedidoFacturado {
  statusCode: 409;
  message: string;
  error: string;
  factura: FacturaEmpleado;
}

export interface LineaPedidoPorEmpacar {
  varianteId: number;
  codigo: string;
  nombre: string;
  variante: string | null;
  codigoVariante: string | null;
  cantidad: number;
  ubicacion: UbicacionResumen | null;
  empacada: boolean;
}

export interface SolicitudMarcarLineaEmpaque {
  empacada: boolean;
}

export interface LineaPendienteEmpaque {
  varianteId: number;
  nombre: string;
}

export interface ErrorLineasSinEmpacar {
  statusCode: 409;
  message: string;
  error: 'Conflict';
  lineas: LineaPendienteEmpaque[];
}

export interface LineaPedidoEntrega {
  varianteId: number;
  codigo: string;
  nombre: string;
  variante: string | null;
  codigoVariante: string | null;
  cantidad: number;
}

export interface PedidoEntrega {
  numero: number;
  estado: EstadoPedido;
  fecha: string;
  fechaEntrega: string | null;
  cliente: Pick<ClienteResumen, 'id' | 'nombre' | 'telefono' | 'direccion'>;
  nota: string | null;
  lineas: LineaPedidoEntrega[];
}

export interface TableroEntregas {
  asignadas: PedidoEntrega[];
}

export interface RepartidorDespacho {
  id: number;
  nombre: string;
}

export interface PedidoDespacho extends PedidoEntrega {
  repartidor: RepartidorDespacho;
}

export interface PedidoAsignacion extends PedidoEntrega {
  repartidor: RepartidorDespacho | null;
}

export interface SolicitudAsignarEntrega {
  repartidorId: number | null;
}

export interface TableroDespacho {
  sinAsignar: PedidoEntrega[];
  asignados: PedidoDespacho[];
  repartidores: RepartidorDespacho[];
}

export interface PedidoPorEmpacar {
  numero: number;
  fecha: string;
  cliente: Pick<ClienteResumen, 'id' | 'nombre'>;
  nota: string | null;
  lineas: LineaPedidoPorEmpacar[];
}

export interface FiltroPedidosPorEmpacar {
  pagina?: number;
  porPagina?: number;
}

export interface PaginaPedidosPorEmpacar {
  pedidos: PedidoPorEmpacar[];
  total: number;
  pagina: number;
  porPagina: number;
  totalPaginas: number;
}

export interface FiltroDevoluciones {
  estado?: EstadoDevolucion;
  pagina?: number;
  porPagina?: number;
}

export interface LineaDevolucion {
  varianteId: number;
  codigo: string;
  nombre: string;
  variante: string | null;
  codigoVariante: string | null;
  cantidadPedida: number;
  precioUnitario: number;
}

export interface ResolucionDevolucion {
  fecha: string;
  usuario: ReferenciaUsuario;
}

export interface ResumenDevolucion {
  id: number;
  fecha: string;
  estado: EstadoDevolucion;
  cantidad: number;
  motivo: string;
  montoCredito: number;
  fotos: number;
  pedido: { numero: number; estado: EstadoPedido };
  cliente: Pick<ClienteResumen, 'id' | 'nombre'>;
  linea: LineaDevolucion;
  resolucion: ResolucionDevolucion | null;
}

export interface FotoDevolucion {
  id: number;
  url: string;
}

export interface DetalleDevolucion extends Omit<ResumenDevolucion, 'fotos'> {
  fotos: FotoDevolucion[];
}

export interface PaginaDevoluciones {
  devoluciones: ResumenDevolucion[];
  total: number;
  pagina: number;
  porPagina: number;
  totalPaginas: number;
}

export interface PedidoEmpacado {
  numero: number;
  estado: EstadoPedido;
  fechaEmpaque: string | null;
  empacador: ReferenciaUsuario | null;
}

export interface FiltroFacturas {
  estado?: EstadoFactura;
  clienteId?: number;
  desde?: string;
  hasta?: string;
  pagina?: number;
  porPagina?: number;
}

export interface ResumenFacturaListado extends FacturaPedidoCliente {
  cliente: Pick<ClienteResumen, 'id' | 'nombre'>;
  pedido: { numero: number };
}

export interface PaginaFacturas {
  facturas: ResumenFacturaListado[];
  total: number;
  pagina: number;
  porPagina: number;
  totalPaginas: number;
}

export type ClienteFiltroFacturas = Pick<ClienteResumen, 'id' | 'nombre'>;

export interface BusquedaClientesFacturas {
  busqueda?: string;
}

export interface LineaFacturaDetalle {
  varianteId: number;
  codigo: string;
  producto: string;
  variante: string | null;
  codigoVariante: string | null;
  cantidad: number;
  precioUnitario: number;
  subtotal: number;
}

export interface DetalleFacturaInterna extends FacturaPedidoCliente {
  cliente: Pick<ClienteResumen, 'id' | 'nombre'>;
  pedido: { numero: number; estado: EstadoPedido };
  planCuotas: PlanCuotasConEstado | null;
  lineas: LineaFacturaDetalle[];
  pagos: PagoDeFactura[];
}

export interface FacturaAnulada extends DetalleFacturaInterna {
  excepcionesAbiertas: number;
}

export interface SolicitudAnularFactura {
  motivo: string;
}
