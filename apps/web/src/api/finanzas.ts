import type {
  CobroFactura,
  CuadreRegistrado,
  DetalleCuadre,
  DetalleExcepcionPago,
  EfectivoPendiente,
  FiltroCuadres,
  FiltroExcepcionesPago,
  FiltroFacturasCompletadas,
  FiltroFacturasPorCobrar,
  FiltroHistorialCobros,
  FiltroTransferenciasPendientes,
  PaginaCuadres,
  PaginaExcepcionesPago,
  PaginaFacturasCompletadas,
  PaginaFacturasPorCobrar,
  PaginaHistorialCobros,
  PaginaTransferenciasPendientes,
  PagosEnRevision,
  RepartidorConCuadres,
  RespuestaConfirmarTransferencia,
  RespuestaRegistrarPago,
  SolicitudAccionExcepcionPago,
  SolicitudRegistrarCuadre,
  SolicitudRegistrarPago,
} from '@almacenity/tipos';
import { solicitar } from './cliente';

const RUTA_FACTURAS_POR_COBRAR = '/finanzas/cobros/facturas';
const RUTA_FACTURAS_COMPLETADAS = '/finanzas/cobros/facturas-completadas';
const RUTA_HISTORIAL_COBROS = '/finanzas/cobros/historial';
const RUTA_FACTURAS = '/finanzas/facturas';
const RUTA_TRANSFERENCIAS_PENDIENTES = '/finanzas/cobros/transferencias-pendientes';
const RUTA_PAGOS = '/finanzas/pagos';
const RUTA_CUADRES = '/finanzas/cuadres';
const RUTA_EXCEPCIONES_PAGO = '/finanzas/excepciones-pago';

function normalizarFiltroFacturas<T extends FiltroFacturasPorCobrar>(
  filtro: T,
): Omit<T, 'busqueda'> & Pick<FiltroFacturasPorCobrar, 'busqueda'> {
  const { busqueda, ...resto } = filtro;
  const texto = busqueda?.trim();
  return texto ? { ...resto, busqueda: texto } : resto;
}

export const clavesFinanzas = {
  todas: ['finanzas'] as const,
  facturasPorCobrar: ['finanzas', 'cobros', 'facturas'] as const,
  listaFacturasPorCobrar: function (filtro: FiltroFacturasPorCobrar) {
    return ['finanzas', 'cobros', 'facturas', 'lista', normalizarFiltroFacturas(filtro)] as const;
  },
  facturasCompletadas: ['finanzas', 'cobros', 'facturas-completadas'] as const,
  listaFacturasCompletadas: function (filtro: FiltroFacturasCompletadas) {
    return [
      'finanzas',
      'cobros',
      'facturas-completadas',
      'lista',
      normalizarFiltroFacturas(filtro),
    ] as const;
  },
  historialCobros: ['finanzas', 'cobros', 'historial'] as const,
  listaHistorialCobros: function (filtro: FiltroHistorialCobros) {
    return ['finanzas', 'cobros', 'historial', 'lista', normalizarFiltroFacturas(filtro)] as const;
  },
  transferenciasPendientes: ['finanzas', 'cobros', 'transferencias-pendientes'] as const,
  listaTransferenciasPendientes: function (filtro: FiltroTransferenciasPendientes) {
    return ['finanzas', 'cobros', 'transferencias-pendientes', 'lista', filtro] as const;
  },
  efectivoPendiente: ['finanzas', 'cuadres', 'efectivo-pendiente'] as const,
  cuadres: ['finanzas', 'cuadres', 'historial'] as const,
  listaCuadres: function (filtro: FiltroCuadres) {
    return ['finanzas', 'cuadres', 'historial', 'lista', filtro] as const;
  },
  cuadre: function (id: number) {
    return ['finanzas', 'cuadres', 'detalle', id] as const;
  },
  repartidoresConCuadres: ['finanzas', 'cuadres', 'repartidores'] as const,
  transferenciasEnRevision: ['finanzas', 'cobros', 'transferencias-en-revision'] as const,
  efectivoEnRevision: ['finanzas', 'cuadres', 'efectivo-en-revision'] as const,
  cobroFactura: function (numero: number) {
    return ['finanzas', 'cobros', 'factura', numero] as const;
  },
  excepcionesPago: ['finanzas', 'excepciones-pago'] as const,
  listasExcepcionesPago: ['finanzas', 'excepciones-pago', 'lista'] as const,
  listaExcepcionesPago: function (filtro: FiltroExcepcionesPago) {
    return ['finanzas', 'excepciones-pago', 'lista', filtro] as const;
  },
  excepcionPago: function (id: number) {
    return ['finanzas', 'excepciones-pago', 'detalle', id] as const;
  },
};

function crearParametrosFacturas(filtro: FiltroFacturasPorCobrar): URLSearchParams {
  const parametros = new URLSearchParams();
  if (filtro.pagina !== undefined) {
    parametros.set('pagina', String(filtro.pagina));
  }
  if (filtro.porPagina !== undefined) {
    parametros.set('porPagina', String(filtro.porPagina));
  }
  const busqueda = filtro.busqueda?.trim();
  if (busqueda) {
    parametros.set('busqueda', busqueda);
  }
  return parametros;
}

function aConsulta(parametros: URLSearchParams): string {
  const texto = parametros.toString();
  return texto ? `?${texto}` : '';
}

function parametrosFacturas(filtro: FiltroFacturasPorCobrar): string {
  return aConsulta(crearParametrosFacturas(filtro));
}

function parametrosHistorial(filtro: FiltroHistorialCobros): string {
  const parametros = crearParametrosFacturas(filtro);
  if (filtro.medio !== undefined) {
    parametros.set('medio', filtro.medio);
  }
  if (filtro.estado !== undefined) {
    parametros.set('estado', filtro.estado);
  }
  return aConsulta(parametros);
}

export function listarFacturasPorCobrar(
  filtro: FiltroFacturasPorCobrar = {},
): Promise<PaginaFacturasPorCobrar> {
  return solicitar<PaginaFacturasPorCobrar>(
    `${RUTA_FACTURAS_POR_COBRAR}${parametrosFacturas(filtro)}`,
  );
}

export function listarFacturasCompletadas(
  filtro: FiltroFacturasCompletadas = {},
): Promise<PaginaFacturasCompletadas> {
  return solicitar<PaginaFacturasCompletadas>(
    `${RUTA_FACTURAS_COMPLETADAS}${parametrosFacturas(filtro)}`,
  );
}

export function listarHistorialCobros(
  filtro: FiltroHistorialCobros = {},
): Promise<PaginaHistorialCobros> {
  return solicitar<PaginaHistorialCobros>(`${RUTA_HISTORIAL_COBROS}${parametrosHistorial(filtro)}`);
}

export function obtenerCobroFactura(numeroFactura: number): Promise<CobroFactura> {
  return solicitar<CobroFactura>(`${RUTA_FACTURAS}/${numeroFactura}/cobro`);
}

export function registrarPago(
  numeroFactura: number,
  solicitud: SolicitudRegistrarPago,
): Promise<RespuestaRegistrarPago> {
  return solicitar<RespuestaRegistrarPago>(`${RUTA_FACTURAS}/${numeroFactura}/pagos`, {
    metodo: 'POST',
    cuerpo: solicitud,
  });
}

export function listarTransferenciasPendientes(
  filtro: FiltroTransferenciasPendientes = {},
): Promise<PaginaTransferenciasPendientes> {
  const parametros = new URLSearchParams();
  if (filtro.pagina !== undefined) {
    parametros.set('pagina', String(filtro.pagina));
  }
  if (filtro.porPagina !== undefined) {
    parametros.set('porPagina', String(filtro.porPagina));
  }
  const texto = parametros.toString();
  return solicitar<PaginaTransferenciasPendientes>(
    `${RUTA_TRANSFERENCIAS_PENDIENTES}${texto ? `?${texto}` : ''}`,
  );
}

export function confirmarTransferencia(id: number): Promise<RespuestaConfirmarTransferencia> {
  return solicitar<RespuestaConfirmarTransferencia>(`${RUTA_PAGOS}/${id}/confirmar`, {
    metodo: 'POST',
  });
}

export function obtenerEfectivoPendiente(): Promise<EfectivoPendiente> {
  return solicitar<EfectivoPendiente>(`${RUTA_CUADRES}/efectivo-pendiente`);
}

export function registrarCuadre(solicitud: SolicitudRegistrarCuadre): Promise<CuadreRegistrado> {
  return solicitar<CuadreRegistrado>(RUTA_CUADRES, { metodo: 'POST', cuerpo: solicitud });
}

export function listarCuadres(filtro: FiltroCuadres = {}): Promise<PaginaCuadres> {
  const parametros = new URLSearchParams();
  if (filtro.repartidorId !== undefined) {
    parametros.set('repartidorId', String(filtro.repartidorId));
  }
  if (filtro.desde !== undefined) {
    parametros.set('desde', filtro.desde);
  }
  if (filtro.hasta !== undefined) {
    parametros.set('hasta', filtro.hasta);
  }
  if (filtro.pagina !== undefined) {
    parametros.set('pagina', String(filtro.pagina));
  }
  if (filtro.porPagina !== undefined) {
    parametros.set('porPagina', String(filtro.porPagina));
  }
  const texto = parametros.toString();
  return solicitar<PaginaCuadres>(`${RUTA_CUADRES}${texto ? `?${texto}` : ''}`);
}

export function obtenerCuadre(id: number): Promise<DetalleCuadre> {
  return solicitar<DetalleCuadre>(`${RUTA_CUADRES}/${id}`);
}

export function listarRepartidoresConCuadres(): Promise<RepartidorConCuadres[]> {
  return solicitar<RepartidorConCuadres[]>(`${RUTA_CUADRES}/repartidores`);
}

export function listarTransferenciasEnRevision(): Promise<PagosEnRevision> {
  return solicitar<PagosEnRevision>('/finanzas/cobros/transferencias-en-revision');
}

export function listarEfectivoEnRevision(): Promise<PagosEnRevision> {
  return solicitar<PagosEnRevision>(`${RUTA_CUADRES}/efectivo-en-revision`);
}

export function listarExcepcionesPago(
  filtro: FiltroExcepcionesPago = {},
): Promise<PaginaExcepcionesPago> {
  const parametros = new URLSearchParams();
  if (filtro.estado !== undefined) {
    parametros.set('estado', filtro.estado);
  }
  if (filtro.medio !== undefined) {
    parametros.set('medio', filtro.medio);
  }
  if (filtro.custodia !== undefined) {
    parametros.set('custodia', filtro.custodia);
  }
  if (filtro.pagina !== undefined) {
    parametros.set('pagina', String(filtro.pagina));
  }
  if (filtro.porPagina !== undefined) {
    parametros.set('porPagina', String(filtro.porPagina));
  }
  const texto = parametros.toString();
  return solicitar<PaginaExcepcionesPago>(`${RUTA_EXCEPCIONES_PAGO}${texto ? `?${texto}` : ''}`);
}

export function obtenerExcepcionPago(id: number): Promise<DetalleExcepcionPago> {
  return solicitar<DetalleExcepcionPago>(`${RUTA_EXCEPCIONES_PAGO}/${id}`);
}

export function ejecutarAccionExcepcionPago(
  id: number,
  solicitud: SolicitudAccionExcepcionPago,
): Promise<DetalleExcepcionPago> {
  return solicitar<DetalleExcepcionPago>(`${RUTA_EXCEPCIONES_PAGO}/${id}/acciones`, {
    metodo: 'POST',
    cuerpo: solicitud,
  });
}
