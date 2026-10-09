import type { QueryClient } from '@tanstack/react-query';
import type {
  AlertaStock,
  Categoria,
  FiltroAlertas,
  FiltroMovimientos,
  FiltroProductos,
  FotoProducto,
  MovimientoRegistrado,
  PaginaMovimientos,
  PrecioHistorial,
  ProductoDetalleConCostos,
  ProductoResumen,
  ResumenAlertas,
  SolicitudActualizarProducto,
  SolicitudActualizarVariante,
  SolicitudAsignarUbicacion,
  SolicitudCrearCategoria,
  SolicitudCrearProducto,
  SolicitudProgramarPrecio,
  SolicitudRegistrarAjuste,
  SolicitudRegistrarEntrada,
  SolicitudRegistrarSalida,
  UbicacionConConteo,
  VarianteConCosto,
} from '@almacenity/tipos';
import { solicitar } from './cliente';

const RUTA_INVENTARIO = '/inventario';

export const clavesInventario = {
  todas: ['inventario'] as const,
  categorias: ['inventario', 'categorias'] as const,
  productos: ['inventario', 'productos'] as const,
  ubicaciones: ['inventario', 'ubicaciones'] as const,
  alertasTodas: ['inventario', 'alertas'] as const,
  resumenAlertas: ['inventario', 'alertas', 'resumen'] as const,
  alertas: function (filtro: FiltroAlertas) {
    return ['inventario', 'alertas', 'lista', filtro] as const;
  },
  listaProductos: function (filtro: FiltroProductos) {
    return ['inventario', 'productos', 'lista', filtro] as const;
  },
  detalleProducto: function (id: number) {
    return ['inventario', 'productos', 'detalle', id] as const;
  },
  movimientosProducto: function (id: number, filtro: FiltroMovimientos) {
    return ['inventario', 'productos', 'movimientos', id, filtro] as const;
  },
  preciosProducto: function (id: number) {
    return ['inventario', 'productos', 'precios', id] as const;
  },
};

export function invalidarProductosYAlertas(clienteConsultas: QueryClient): Promise<unknown> {
  return Promise.all([
    clienteConsultas.invalidateQueries({ queryKey: clavesInventario.productos }),
    clienteConsultas.invalidateQueries({ queryKey: clavesInventario.alertasTodas }),
  ]);
}

function construirConsulta(filtro: FiltroProductos): string {
  const parametros = new URLSearchParams();
  if (filtro.busqueda) {
    parametros.set('busqueda', filtro.busqueda);
  }
  if (filtro.categoriaId !== undefined) {
    parametros.set('categoriaId', String(filtro.categoriaId));
  }
  if (filtro.activo !== undefined) {
    parametros.set('activo', String(filtro.activo));
  }
  if (filtro.ubicacionId !== undefined) {
    parametros.set('ubicacionId', String(filtro.ubicacionId));
  }
  if (filtro.sinUbicacion !== undefined) {
    parametros.set('sinUbicacion', String(filtro.sinUbicacion));
  }
  const texto = parametros.toString();
  return texto ? `?${texto}` : '';
}

export function listarCategorias(): Promise<Categoria[]> {
  return solicitar<Categoria[]>(`${RUTA_INVENTARIO}/categorias`);
}

export function crearCategoria(solicitud: SolicitudCrearCategoria): Promise<Categoria> {
  return solicitar<Categoria>(`${RUTA_INVENTARIO}/categorias`, {
    metodo: 'POST',
    cuerpo: solicitud,
  });
}

export function listarProductos(filtro: FiltroProductos): Promise<ProductoResumen[]> {
  return solicitar<ProductoResumen[]>(`${RUTA_INVENTARIO}/productos${construirConsulta(filtro)}`);
}

export function obtenerProducto(id: number): Promise<ProductoDetalleConCostos> {
  return solicitar<ProductoDetalleConCostos>(`${RUTA_INVENTARIO}/productos/${id}`);
}

export function crearProducto(
  solicitud: SolicitudCrearProducto,
): Promise<ProductoDetalleConCostos> {
  return solicitar<ProductoDetalleConCostos>(`${RUTA_INVENTARIO}/productos`, {
    metodo: 'POST',
    cuerpo: solicitud,
  });
}

export function actualizarProducto(
  id: number,
  solicitud: SolicitudActualizarProducto,
): Promise<ProductoDetalleConCostos> {
  return solicitar<ProductoDetalleConCostos>(`${RUTA_INVENTARIO}/productos/${id}`, {
    metodo: 'PATCH',
    cuerpo: solicitud,
  });
}

export function subirFoto(
  productoId: number,
  archivo: Blob,
  varianteId?: number,
): Promise<FotoProducto> {
  const formulario = new FormData();
  formulario.append('foto', archivo);
  if (varianteId !== undefined) {
    formulario.append('varianteId', String(varianteId));
  }
  return solicitar<FotoProducto>(`${RUTA_INVENTARIO}/productos/${productoId}/fotos`, {
    metodo: 'POST',
    cuerpo: formulario,
  });
}

export function marcarFotoPrincipal(productoId: number, fotoId: number): Promise<FotoProducto> {
  return solicitar<FotoProducto>(
    `${RUTA_INVENTARIO}/productos/${productoId}/fotos/${fotoId}/principal`,
    { metodo: 'PATCH' },
  );
}

export function eliminarFoto(productoId: number, fotoId: number): Promise<void> {
  return solicitar<void>(`${RUTA_INVENTARIO}/productos/${productoId}/fotos/${fotoId}`, {
    metodo: 'DELETE',
  });
}

export function registrarEntrada(
  solicitud: SolicitudRegistrarEntrada,
): Promise<MovimientoRegistrado[]> {
  return solicitar<MovimientoRegistrado[]>(`${RUTA_INVENTARIO}/movimientos/entradas`, {
    metodo: 'POST',
    cuerpo: solicitud,
  });
}

export function registrarSalida(
  solicitud: SolicitudRegistrarSalida,
): Promise<MovimientoRegistrado[]> {
  return solicitar<MovimientoRegistrado[]>(`${RUTA_INVENTARIO}/movimientos/salidas`, {
    metodo: 'POST',
    cuerpo: solicitud,
  });
}

export function registrarAjuste(
  solicitud: SolicitudRegistrarAjuste,
): Promise<MovimientoRegistrado[]> {
  return solicitar<MovimientoRegistrado[]>(`${RUTA_INVENTARIO}/movimientos/ajustes`, {
    metodo: 'POST',
    cuerpo: solicitud,
  });
}

export function listarPrecios(productoId: number): Promise<PrecioHistorial[]> {
  return solicitar<PrecioHistorial[]>(`${RUTA_INVENTARIO}/productos/${productoId}/precios`);
}

export function programarPrecio(
  productoId: number,
  solicitud: SolicitudProgramarPrecio,
): Promise<PrecioHistorial> {
  return solicitar<PrecioHistorial>(`${RUTA_INVENTARIO}/productos/${productoId}/precios`, {
    metodo: 'POST',
    cuerpo: solicitud,
  });
}

export function cancelarPrecio(productoId: number, precioId: number): Promise<void> {
  return solicitar<void>(`${RUTA_INVENTARIO}/productos/${productoId}/precios/${precioId}`, {
    metodo: 'DELETE',
  });
}

export function listarUbicaciones(): Promise<UbicacionConConteo[]> {
  return solicitar<UbicacionConConteo[]>(`${RUTA_INVENTARIO}/ubicaciones`);
}

export function asignarUbicacion(
  productoId: number,
  solicitud: SolicitudAsignarUbicacion,
): Promise<ProductoResumen> {
  return solicitar<ProductoResumen>(`${RUTA_INVENTARIO}/productos/${productoId}/ubicacion`, {
    metodo: 'PUT',
    cuerpo: solicitud,
  });
}

export function quitarUbicacion(productoId: number): Promise<ProductoResumen> {
  return solicitar<ProductoResumen>(`${RUTA_INVENTARIO}/productos/${productoId}/ubicacion`, {
    metodo: 'DELETE',
  });
}

export function listarAlertas(filtro: FiltroAlertas): Promise<AlertaStock[]> {
  const parametros = new URLSearchParams();
  if (filtro.busqueda) {
    parametros.set('busqueda', filtro.busqueda);
  }
  if (filtro.categoriaId !== undefined) {
    parametros.set('categoriaId', String(filtro.categoriaId));
  }
  const texto = parametros.toString();
  return solicitar<AlertaStock[]>(`${RUTA_INVENTARIO}/alertas-stock${texto ? `?${texto}` : ''}`);
}

export function obtenerResumenAlertas(): Promise<ResumenAlertas> {
  return solicitar<ResumenAlertas>(`${RUTA_INVENTARIO}/alertas-stock/resumen`);
}

export function actualizarVariante(
  id: number,
  solicitud: SolicitudActualizarVariante,
): Promise<VarianteConCosto> {
  return solicitar<VarianteConCosto>(`${RUTA_INVENTARIO}/variantes/${id}`, {
    metodo: 'PATCH',
    cuerpo: solicitud,
  });
}

export function listarMovimientos(
  productoId: number,
  filtro: FiltroMovimientos,
): Promise<PaginaMovimientos> {
  const parametros = new URLSearchParams();
  if (filtro.varianteId !== undefined) {
    parametros.set('varianteId', String(filtro.varianteId));
  }
  if (filtro.tipo) {
    parametros.set('tipo', filtro.tipo);
  }
  if (filtro.desde) {
    parametros.set('desde', filtro.desde);
  }
  if (filtro.hasta) {
    parametros.set('hasta', filtro.hasta);
  }
  if (filtro.cursor) {
    parametros.set('cursor', filtro.cursor);
  }
  if (filtro.limite !== undefined) {
    parametros.set('limite', String(filtro.limite));
  }
  const texto = parametros.toString();
  return solicitar<PaginaMovimientos>(
    `${RUTA_INVENTARIO}/productos/${productoId}/movimientos${texto ? `?${texto}` : ''}`,
  );
}
