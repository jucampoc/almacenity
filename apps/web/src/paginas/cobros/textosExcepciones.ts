import type {
  CustodiaExcepcionPago,
  EstadoExcepcionPago,
  ExcepcionPago,
  ResultadoExcepcionPago,
  TipoEventoExcepcionPago,
} from '@almacenity/tipos';

export const POR_PAGINA_EXCEPCIONES = 10;

export const ETIQUETAS_ESTADO_EXCEPCION: Record<EstadoExcepcionPago, string> = {
  abierta: 'Abierta',
  cerrada: 'Cerrada',
};

export const ETIQUETAS_RESULTADO_EXCEPCION: Record<ResultadoExcepcionPago, string> = {
  no_recibida: 'No recibida',
  registrado_por_error: 'Registrado por error',
  devuelta: 'Devuelta al cliente',
};

const ETIQUETAS_CUSTODIA: Record<Exclude<CustodiaExcepcionPago, 'persona'>, string> = {
  sin_verificar: 'Sin verificar',
  banco: 'En el banco',
};

export function describirCustodia(excepcion: Pick<ExcepcionPago, 'custodia' | 'custodio'>): string {
  if (excepcion.custodia === 'persona') {
    return excepcion.custodio ? `Con ${excepcion.custodio.nombre}` : 'Con una persona';
  }
  return ETIQUETAS_CUSTODIA[excepcion.custodia];
}

export function describirTotalExcepciones(total: number): string {
  return total === 1 ? '1 excepción' : `${total} excepciones`;
}

export const ETIQUETAS_EVENTO_EXCEPCION: Record<TipoEventoExcepcionPago, string> = {
  abierta: 'Abierta',
  recepcion_verificada: 'Recepción verificada',
  entregado_a_bodega: 'Entregado a la bodega',
  no_recibida: 'Marcada como no recibida',
  registrado_por_error: 'Registrado por error',
  devuelta: 'Devuelta al cliente',
};
