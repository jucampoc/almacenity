export const NOMBRE_VARIANTE_UNICA = 'Única';

export interface Categoria {
  id: number;
  nombre: string;
}

export interface EnlacesTienda {
  subdominio: string;
  tienda: string | null;
  codigoMayorista: string | null;
  categorias: Categoria[];
}

export interface CategoriaConConteo extends Categoria {
  productos: number;
  productosActivos: number;
}

export interface SolicitudRenombrarCategoria {
  nombre: string;
}

export interface SolicitudMoverProductos {
  categoriaDestinoId: number;
}

export interface ResultadoMoverProductos {
  movidos: number;
}

export interface ErrorCategoriaConProductos {
  statusCode: 409;
  message: string;
  error: string;
  productos: number;
}

export interface UbicacionResumen {
  id: number;
  cuarto: string;
  caja: string;
}

export interface VarianteResumen {
  id: number;
  nombre: string;
  codigo: string | null;
  stockActual: number;
  stockReservado: number;
  stockDisponible: number;
  stockMinimo: number;
  activo: boolean;
}

export interface VarianteConCosto extends VarianteResumen {
  costoPromedio: number;
}

export interface FotoProducto {
  id: number;
  url: string;
  urlMiniatura: string;
  principal: boolean;
  varianteId: number | null;
}

export interface FotoPrincipal {
  url: string;
  urlMiniatura: string;
}

export interface ProductoResumen {
  id: number;
  codigo: string;
  nombre: string;
  categoria: Categoria;
  ubicacion: UbicacionResumen | null;
  precioVigente: number | null;
  descuentoPorcentaje: number | null;
  precioFinal: number | null;
  manejaVariantes: boolean;
  activo: boolean;
  stockDisponibleTotal: number;
  bajoMinimo: boolean;
  fotoPrincipal: FotoPrincipal | null;
}

export interface PrecioProgramado {
  id: number;
  precio: number;
  vigenteDesde: string;
}

export interface ProductoDetalle extends ProductoResumen {
  descripcion: string | null;
  precioProgramado: PrecioProgramado | null;
  variantes: VarianteResumen[];
  fotos: FotoProducto[];
  creadoEn: string;
}

export interface ProductoDetalleConCostos extends ProductoDetalle {
  variantes: VarianteConCosto[];
}

export interface FiltroProductos {
  busqueda?: string;
  categoriaId?: number;
  activo?: boolean;
  ubicacionId?: number;
  sinUbicacion?: boolean;
}

export interface SolicitudVarianteNueva {
  nombre?: string;
  codigo?: string;
  costo: number;
  stockMinimo: number;
  stockInicial?: number;
}

export interface SolicitudCrearProducto {
  codigo: string;
  nombre: string;
  descripcion?: string;
  categoriaId: number;
  precio: number;
  descuentoPorcentaje?: number | null;
  manejaVariantes: boolean;
  variantes: SolicitudVarianteNueva[];
}

export interface SolicitudActualizarProducto {
  nombre?: string;
  descripcion?: string | null;
  categoriaId?: number;
  activo?: boolean;
  descuentoPorcentaje?: number | null;
}

export interface SolicitudCrearCategoria {
  nombre: string;
}

export const TIPOS_MOVIMIENTO = ['entrada', 'salida', 'ajuste', 'devolucion', 'merma'] as const;

export type TipoMovimiento = (typeof TIPOS_MOVIMIENTO)[number];

export interface LineaEntrada {
  varianteId: number;
  cantidad: number;
  costoUnitario: number;
}

export interface SolicitudRegistrarEntrada {
  lineas: LineaEntrada[];
  nota?: string;
}

export interface MovimientoRegistrado {
  id: number;
  varianteId: number;
  producto: { id: number; codigo: string; nombre: string };
  variante: string;
  tipo: TipoMovimiento;
  cantidad: number;
  costoUnitario: number | null;
  stockResultante: number;
  costoPromedioResultante: number;
  fecha: string;
}

export interface LineaSalida {
  varianteId: number;
  cantidad: number;
}

export interface SolicitudRegistrarSalida {
  lineas: LineaSalida[];
  motivo: string;
}

export interface LineaAjuste {
  varianteId: number;
  stockContado: number;
}

export interface SolicitudRegistrarAjuste {
  lineas: LineaAjuste[];
  motivo: string;
}

export const ESTADOS_PRECIO = ['vigente', 'programado', 'anterior'] as const;

export type EstadoPrecio = (typeof ESTADOS_PRECIO)[number];

export type OrigenAccion = 'persona' | 'bot';

export interface PrecioHistorial {
  id: number;
  precio: number;
  vigenteDesde: string;
  estado: EstadoPrecio;
  usuario: { id: number; nombre: string };
  origen: OrigenAccion;
  creadoEn: string;
}

export interface SolicitudProgramarPrecio {
  precio: number;
  vigenteDesde: string;
}

export interface UbicacionConConteo extends UbicacionResumen {
  productos: number;
}

export interface CuartoConCajas {
  id: number;
  nombre: string;
  cajas: number;
}

export interface SolicitudGuardarCuarto {
  nombre: string;
}

export interface SolicitudGuardarUbicacion {
  cuartoId: number;
  caja: string;
}

export interface SolicitudAsignarUbicacion {
  cuarto: string;
  caja: string;
}

export interface ProductoAlerta {
  id: number;
  codigo: string;
  nombre: string;
  fotoPrincipal: FotoPrincipal | null;
  ubicacion: UbicacionResumen | null;
  categoria: Categoria;
}

export interface AlertaStock {
  varianteId: number;
  producto: ProductoAlerta;
  variante: string | null;
  stockActual: number;
  stockReservado: number;
  stockDisponible: number;
  stockMinimo: number;
  faltante: number;
  agotado: boolean;
  costoPromedio: number;
  valorReposicion: number;
}

export interface ResumenAlertas {
  total: number;
  agotadas: number;
}

export interface FiltroAlertas {
  categoriaId?: number;
  busqueda?: string;
}

export interface SolicitudActualizarVariante {
  stockMinimo: number;
}

export interface MovimientoHistorial {
  id: number;
  fecha: string;
  tipo: TipoMovimiento;
  cantidad: number;
  variante: { id: number; nombre: string } | null;
  costoUnitario: number | null;
  stockResultante: number;
  motivo: string | null;
  usuario: { id: number; nombre: string };
  origen: OrigenAccion;
  pedidoId: number | null;
}

export interface FiltroMovimientos {
  varianteId?: number;
  tipo?: TipoMovimiento;
  desde?: string;
  hasta?: string;
  cursor?: string;
  limite?: number;
}

export interface PaginaMovimientos {
  movimientos: MovimientoHistorial[];
  siguienteCursor: string | null;
}
