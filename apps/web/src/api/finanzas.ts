import type {
  FiltroFacturasPorCobrar,
  FiltroTransferenciasPendientes,
  PaginaFacturasPorCobrar,
  PaginaTransferenciasPendientes,
  RespuestaConfirmarTransferencia,
  RespuestaRegistrarPago,
  SolicitudRegistrarPago,
} from '@almacenity/tipos';
import { solicitar } from './cliente';

const RUTA_FACTURAS_POR_COBRAR = '/finanzas/cobros/facturas';
const RUTA_FACTURAS = '/finanzas/facturas';
const RUTA_TRANSFERENCIAS_PENDIENTES = '/finanzas/cobros/transferencias-pendientes';
const RUTA_PAGOS = '/finanzas/pagos';

export const clavesFinanzas = {
  todas: ['finanzas'] as const,
  facturasPorCobrar: ['finanzas', 'cobros', 'facturas'] as const,
  listaFacturasPorCobrar: function (filtro: FiltroFacturasPorCobrar) {
    return ['finanzas', 'cobros', 'facturas', 'lista', filtro] as const;
  },
  transferenciasPendientes: ['finanzas', 'cobros', 'transferencias-pendientes'] as const,
  listaTransferenciasPendientes: function (filtro: FiltroTransferenciasPendientes) {
    return ['finanzas', 'cobros', 'transferencias-pendientes', 'lista', filtro] as const;
  },
};

export function listarFacturasPorCobrar(
  filtro: FiltroFacturasPorCobrar = {},
): Promise<PaginaFacturasPorCobrar> {
  const parametros = new URLSearchParams();
  if (filtro.pagina !== undefined) {
    parametros.set('pagina', String(filtro.pagina));
  }
  if (filtro.porPagina !== undefined) {
    parametros.set('porPagina', String(filtro.porPagina));
  }
  const texto = parametros.toString();
  return solicitar<PaginaFacturasPorCobrar>(
    `${RUTA_FACTURAS_POR_COBRAR}${texto ? `?${texto}` : ''}`,
  );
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
