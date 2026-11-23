import type {
  AccionExcepcionPago,
  CustodiaExcepcionPago,
  EstadoExcepcionPago,
  ExcepcionPago,
  ResultadoExcepcionPago,
  TipoEventoExcepcionPago,
} from '@almacenity/tipos';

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

export const ETIQUETAS_EVENTO_EXCEPCION: Record<TipoEventoExcepcionPago, string> = {
  abierta: 'Abierta',
  recepcion_verificada: 'Recepción verificada',
  entregado_a_bodega: 'Entregado a la bodega',
  no_recibida: 'Marcada como no recibida',
  registrado_por_error: 'Registrado por error',
  devuelta: 'Devuelta al cliente',
};

export const ETIQUETAS_ACCION_EXCEPCION: Record<AccionExcepcionPago, string> = {
  verificar_recepcion: 'Verificar que el dinero se recibió',
  marcar_no_recibida: 'Marcar como no recibida',
  registrado_por_error: 'Registrado por error: el dinero no se recibió',
  entregar_a_bodega: 'Entregar el dinero a la bodega',
  devolver_al_cliente: 'Devolver el dinero al cliente',
};

export const DESCRIPCIONES_ACCION_EXCEPCION: Record<AccionExcepcionPago, string> = {
  verificar_recepcion:
    'Registra dónde está el dinero recibido. La excepción sigue abierta hasta devolverlo.',
  marcar_no_recibida:
    'Úsalo si confirmaste que la transferencia nunca llegó. La excepción se cierra sin reembolso.',
  registrado_por_error:
    'Úsalo si el pago se registró pero el dinero nunca se recibió. La excepción se cierra sin reembolso.',
  entregar_a_bodega:
    'Registra quién entrega el dinero y quién lo recibe en la bodega. La excepción sigue abierta.',
  devolver_al_cliente:
    'Registra la devolución del monto completo al cliente. La excepción se cierra con un reembolso.',
};

export const MENSAJES_ACCION_EXITOSA: Record<AccionExcepcionPago, string> = {
  verificar_recepcion: 'Se registró dónde está el dinero.',
  marcar_no_recibida: 'La transferencia quedó marcada como no recibida y la excepción se cerró.',
  registrado_por_error: 'El pago quedó como registrado por error y la excepción se cerró.',
  entregar_a_bodega: 'Se registró la entrega del dinero a la bodega.',
  devolver_al_cliente: 'Se registró la devolución al cliente y la excepción se cerró.',
};
